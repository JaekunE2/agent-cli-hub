use super::pty::Master;
use portable_pty::Child;
use std::{
    io::{Read, Write},
    sync::mpsc::{sync_channel, SyncSender},
    thread,
};

pub fn start(
    master: Master,
    mut child: Box<dyn Child + Send + Sync>,
    mut reader: Box<dyn Read + Send>,
    mut writer: Box<dyn Write + Send>,
    mut events: impl FnMut(Vec<u8>) + Send + 'static,
) -> SyncSender<String> {
    let (tx, rx) = sync_channel::<String>(64);
    // portable-pty 0.9 requests the inherited cursor on Windows before the child can start.
    #[cfg(windows)]
    let (ready, wait_cursor) = sync_channel(1);
    thread::spawn(move || {
        #[cfg(windows)]
        if matches!(wait_cursor.recv(), Ok(true)) && writer.write_all(b"\x1b[1;1R").is_err() {
            return;
        }
        for data in rx {
            if writer.write_all(data.as_bytes()).is_err() {
                break;
            }
        }
    });
    let (done, exit) = sync_channel(1);
    thread::spawn(move || {
        let code = child.wait().map(|s| s.exit_code()).unwrap_or(1);
        // Closing ConPTY drains output. Never hold the state lock while closing.
        let handle = master.lock().ok().and_then(|mut slot| slot.take());
        drop(handle);
        let _ = done.send(code);
    });
    thread::spawn(move || {
        let mut bytes = [0u8; 16385];
        #[cfg(windows)]
        {
            let mut first = Vec::new();
            for &b in b"\x1b[6n" {
                let mut byte = [0];
                if reader.read_exact(&mut byte).is_err() {
                    break;
                }
                first.push(byte[0]);
                if b != byte[0] {
                    break;
                }
            }
            let request = first == b"\x1b[6n";
            let _ = ready.send(request);
            if !request && !first.is_empty() {
                first.insert(0, 0);
                events(first);
            }
        }
        loop {
            match reader.read(&mut bytes[1..]) {
                Ok(0) => break,
                Ok(n) => {
                    events(bytes[..=n].to_vec());
                }
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(_) => break,
            }
        }
        let mut packet = vec![1];
        packet.extend(exit.recv().unwrap_or(1).to_le_bytes());
        events(packet);
    });
    tx
}

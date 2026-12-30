use napi::{bindgen_prelude::Buffer, threadsafe_function::ThreadsafeFunction, Error, Result};
use napi_derive::napi;
use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use std::{
    collections::HashMap,
    sync::{mpsc::SyncSender, Arc, Mutex},
};

pub type Master = Arc<Mutex<Option<Box<dyn MasterPty + Send>>>>;

fn size(cols: u32, rows: u32) -> Result<PtySize> {
    if !(1..=32767).contains(&cols) || !(1..=32767).contains(&rows) {
        return Err(Error::from_reason("Invalid terminal size"));
    }
    Ok(PtySize {
        cols: cols as u16,
        rows: rows as u16,
        ..Default::default()
    })
}

#[napi]
pub struct Terminal {
    master: Master,
    input: SyncSender<String>,
    killer: Box<dyn ChildKiller + Send + Sync>,
    pid: u32,
}

#[napi]
impl Terminal {
    #[napi(factory)]
    pub fn open(
        cmd: String,
        args: Vec<String>,
        cwd: Option<String>,
        env: HashMap<String, String>,
        cols: u32,
        rows: u32,
        events: ThreadsafeFunction<Buffer, (), Buffer, napi::Status, true, false, 64>,
    ) -> Result<Self> {
        let pair = native_pty_system()
            .openpty(size(cols, rows)?)
            .map_err(|_| Error::from_reason("Cannot open ConPTY"))?;
        let reader = pair
            .master
            .try_clone_reader()
            .map_err(|_| Error::from_reason("Cannot open output"))?;
        let writer = pair
            .master
            .take_writer()
            .map_err(|_| Error::from_reason("Cannot open input"))?;
        let mut builder = CommandBuilder::new(cmd);
        builder.args(args);
        if let Some(dir) = cwd {
            builder.cwd(dir);
        }
        builder.env_clear();
        for (key, value) in env {
            if !key.eq_ignore_ascii_case("__COMPAT_LAYER") {
                builder.env(key, value);
            }
        }
        let child = pair
            .slave
            .spawn_command(builder)
            .map_err(|_| Error::from_reason("ConPTY launch failed"))?;
        drop(pair.slave);
        let pid = child.process_id().unwrap_or_default();
        let killer = child.clone_killer();
        let master = Arc::new(Mutex::new(Some(pair.master)));
        let input = crate::pty_io::start(master.clone(), child, reader, writer, move |packet| {
            events.call(Ok(packet.into()), napi::threadsafe_function::ThreadsafeFunctionCallMode::Blocking);
        });
        Ok(Self {
            master,
            input,
            killer,
            pid,
        })
    }

    #[napi(getter)]
    pub fn pid(&self) -> u32 {
        self.pid
    }

    #[napi]
    pub fn write(&self, data: String) -> Result<()> {
        self.input
            .try_send(data)
            .map_err(|_| Error::from_reason("Terminal input closed or busy"))
    }

    #[napi]
    pub fn resize(&self, cols: u32, rows: u32) -> Result<()> {
        let dims = size(cols, rows)?;
        let lock = self
            .master
            .lock()
            .map_err(|_| Error::from_reason("Terminal unavailable"))?;
        lock.as_ref()
            .ok_or_else(|| Error::from_reason("Terminal closed"))?
            .resize(dims)
            .map_err(|_| Error::from_reason("Terminal resize failed"))
    }

    #[napi]
    pub fn kill(&mut self) {
        let _ = self.killer.kill();
    }
}

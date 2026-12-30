use super::*;
use std::sync::mpsc;
pub fn json(raw:&[u8])->Result<V>{
    serde_json::from_slice(raw.strip_prefix(b"\xef\xbb\xbf").unwrap_or(raw)).map_err(|_|UNAVAILABLE)
}

fn command(args:&[&str])->Result<Command>{
    let mut cmd=Command::new(exe("wsb.exe").ok_or(UNAVAILABLE)?);
    cmd.args(args).stdin(Stdio::null()).stderr(Stdio::null()).stdout(Stdio::null());
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    Ok(cmd)
}
pub fn call(args:&[&str],timeout:u64)->Result<Vec<u8>>{
    static SLOTS:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(4);
    let permit=SLOTS.try_acquire().map_err(|_|BUSY)?;
    let mut child=command(args)?.stdout(Stdio::piped()).spawn().map_err(|_|UNAVAILABLE)?;
    let (tx,rx)=mpsc::channel();
    std::thread::spawn(move||{
        let _slot=permit;
        let mut out=Vec::new();
        let data=child.stdout.take().is_some_and(|r|r.take(131073).read_to_end(&mut out).is_ok());
        let ok=child.wait().is_ok_and(|s|s.success());
        let _=tx.send(if data && ok && out.len()<=131072{Ok(out)}else{Err(UNAVAILABLE)});
    });
    rx.recv_timeout(Duration::from_secs(timeout)).unwrap_or(Err(UNAVAILABLE))
}
pub fn connect(id:&str)->Result<()>{
    let mut child=command(&["connect","--id",id])?.spawn().map_err(|_|UNAVAILABLE)?;
    let (tx,rx)=mpsc::channel();
    std::thread::spawn(move||{let _=tx.send(child.wait().is_ok_and(|s|s.success()));});
    match rx.recv_timeout(Duration::from_secs(1)){
        Ok(true)|Err(mpsc::RecvTimeoutError::Timeout)=>Ok(()),
        _=>Err(UNAVAILABLE),
    }
}
// Only temporary bridge storage is writable. Workspace shares come from the read-only XML.
pub fn share(id:&str,dir:&tempfile::TempDir,guest:&str)->Result<()>{
    call(&["share","--id",id,"--host-path",dir.path().to_str().ok_or(INVALID)?,
        "--sandbox-path",guest,"--allow-write","--raw"],20).map(drop)
}
pub fn guest(id:&str,cmd:&str)->Result<std::process::Child>{
    command(&["exec","--id",id,"--command",cmd,"--run-as","ExistingLogin","--raw"])?
        .spawn().map_err(|_|UNAVAILABLE)
}

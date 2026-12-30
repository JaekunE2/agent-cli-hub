use super::*;
#[cfg(any(test,windows))] mod cursor;
use std::{io::{BufRead,BufReader,Read},process::{Command,Child,Stdio},sync::mpsc};

pub fn command(port:u16,agent:&str,account:&str,args:V)->Option<(Command,tempfile::TempDir)>{
    let env=crate::launch::child_env("",agent,account,port).ok()?;
    let selected=crate::store::link::resolve(agent,args.clone()).ok();
    #[cfg(windows)]
    let selected=selected.or_else(||{
        if agent!="cursor"{return None}
        let root=PathBuf::from(std::env::var_os("LOCALAPPDATA")?).join("cursor-agent");
        cursor::installed(&root,&args)
    });
    let exe=selected?;
    let cwd=tempfile::Builder::new().prefix("hub-review-").tempdir().ok()?;
    let mut cmd=Command::new(exe["cmd"].as_str()?);
    for arg in rows(&exe["args"]){cmd.arg(arg.as_str()?);}
    cmd.current_dir(cwd.path()).env_clear().stderr(Stdio::null()).stdout(Stdio::piped());
    for (k,v) in env.as_object()? {
        if !k.starts_with("ACH_"){cmd.env(k,v.as_str()?);}
    }
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    Some((cmd,cwd))
}

pub fn events(mut child:Child,cwd:tempfile::TempDir,permit:tokio::sync::SemaphorePermit<'static>)->Option<mpsc::Receiver<V>>{
    let out=child.stdout.take()?;
    let (tx,rx)=mpsc::sync_channel(16);
    // Keep the slot until the owned worker exits, including after a failed handshake.
    std::thread::spawn(move||{
        let _permit=permit;
        let mut r=BufReader::new(out.take(16*1024*1024));
        let mut buf=vec![];
        while r.read_until(b'\n',&mut buf).is_ok_and(|n|n>0 && n<=2*1024*1024) {
            if let Ok(v)=serde_json::from_slice::<V>(&buf){
                if tx.send(v).is_err(){break}
            }
            buf.clear();
        }
        drop(tx);
        drop(r);
        let _=child.wait();
        drop(cwd);
    });
    Some(rx)
}

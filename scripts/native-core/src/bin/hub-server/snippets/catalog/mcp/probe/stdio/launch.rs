use super::*;
use std::time::{Duration,Instant};

pub(super) fn environment(cfg:&V)->R<Vec<(&str,&str)>>{
    let mut env=vec![];
    for (key,val) in cfg["env"].as_object().into_iter().flatten(){
        let k=key.to_ascii_uppercase();
        let v=val.as_str().ok_or(BAD)?;
        if env.len()>=32||k.len()>96||k.is_empty()||v.len()>8192||v.contains('\0')||
            !k.bytes().all(|b|b==b'_'||b.is_ascii_alphanumeric())||
            ["ACH_","HUB_","NODE_","PYTHON","GIT_","LD_","DYLD_","COMPLUS_","DOTNET_"].iter().any(|p|k.starts_with(p))||
            !(k.starts_with("MCP_")||["_TOKEN","_KEY","_PORT","_URL","_SECRET"].iter().any(|s|k.ends_with(s))){
            return Err(confirm::DENIED)
        }
        env.push((key.as_str(),v));
    }
    Ok(env)
}

impl Plan{
    pub(in super::super) fn run(self,cfg:&V,permit:tokio::sync::SemaphorePermit<'static>)->Option<()>{
        let tmp=tempfile::Builder::new().prefix("hub-mcp-init-").tempdir().ok()?;
        let mut cmd=Command::new(&self.exe);
        cmd.args(self.args).current_dir(tmp.path()).env_clear().envs(environment(cfg).ok()?)
            .env("TEMP",tmp.path()).env("TMP",tmp.path())
            .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
        #[cfg(windows)]{
            use std::os::windows::process::CommandExt;
            cmd.env("SystemRoot",std::env::var_os("SystemRoot")?).creation_flags(0x08000000);
        }
        let mut child=cmd.spawn().ok()?;
        let end=Instant::now()+Duration::from_secs(10);
        let connected=handshake::run(&mut child);
        drop(child.stdin.take());
        drop(child.stdout.take());
        while Instant::now()<end{
            if let Ok(Some(status))=child.try_wait(){return status.success().then_some(()).and(connected)}
            std::thread::sleep(Duration::from_millis(20))
        }
        // Hold this slot until our handle exits, without signalling a user process.
        std::thread::spawn(move||{
            let _=child.wait();
            drop((permit,tmp,self.guards));
        });
        None
    }
}

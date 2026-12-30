use super::*;
use std::{fs::File,io::{Read,Seek},process::{Child,Command,Stdio},time::Instant};

const LIMIT:u64=256*1024;
const EXCESS:Fail=(Code::PAYLOAD_TOO_LARGE,"명령 출력 한도를 초과해 중단했습니다.");
pub(super) struct Running{child:Child,out:File,err:File}

pub(super) fn start(exe:&Path,cwd:&Path,args:&[&str])->Option<Running>{
    let (out,err)=(tempfile::tempfile().ok()?,tempfile::tempfile().ok()?);
    let mut cmd=Command::new(exe);
    cmd.current_dir(cwd).args(args).stdin(Stdio::null()).stdout(out.try_clone().ok()?)
        .stderr(err.try_clone().ok()?).env_clear();
    for k in ["SystemRoot","WINDIR","TEMP","TMP","PATH","LANG","LC_ALL","PATHEXT"]{
        if let Some(value)=std::env::var_os(k){cmd.env(k,value);}
    }
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    Some(Running{child:cmd.spawn().ok()?,out,err})
}

fn output(mut file:File,token:&str,n:usize)->Result<String>{
    file.rewind().map_err(|_|FAILED)?;
    let mut bytes=vec![];
    file.take(LIMIT+1).read_to_end(&mut bytes).map_err(|_|FAILED)?;
    if bytes.len() as u64>LIMIT{return Err(EXCESS)}
    let s=crate::redaction::clean(&String::from_utf8_lossy(&bytes),token);
    Ok(if s.chars().count()<=n{s}else{format!("{}\n…",s.chars().take(n).collect::<String>())})
}

impl Running{
    pub(super) fn finish(self,token:&str,cancel:watch::Receiver<bool>,stop:watch::Receiver<bool>)->Result<V>{
        let start=Instant::now();
        let mut child=self.child;
        loop {
            let error=if *cancel.borrow()||*stop.borrow(){Some(CONFLICT)}
                else if start.elapsed()>=Duration::from_secs(120){Some((Code::GATEWAY_TIMEOUT,"명령 실행 시간 120초가 지나 중단했습니다."))}
                else if [&self.out,&self.err].iter().any(|f|!f.metadata().is_ok_and(|m|m.len()<=LIMIT)){Some(EXCESS)}
                else{None};
            if let Some(e)=error{
                // Only the process started for this exact approval, never a PID search or tree.
                if matches!(child.try_wait(),Ok(None))&&child.kill().is_ok(){let _=child.wait();}
                return Err(e)
            }
            if let Some(code)=child.try_wait().map_err(|_|FAILED)?{
                return Ok(json!({"ok":code.success(),"exitCode":code.code(),
                    "stdout":output(self.out,token,6000)?,"stderr":output(self.err,token,3000)?}))
            }
            std::thread::sleep(Duration::from_millis(35))
        }
    }
}

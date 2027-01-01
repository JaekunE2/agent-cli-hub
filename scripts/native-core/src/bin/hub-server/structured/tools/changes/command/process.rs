use super::*;
use std::{fs::File,io::{Read,Seek},process::{Child,Command,Stdio},time::Instant};

#[cfg(windows)]mod contained;
enum Approved{
    Host(Child),
    #[cfg(windows)] Isolated(contained::ChildHandle),
}
const LIMIT:u64=256*1024;
const EXCESS:Fail=(Code::PAYLOAD_TOO_LARGE,"명령 출력 한도를 초과해 중단했습니다.");
pub(super) struct Running{child:Approved,out:File,err:File}

pub(super) fn start(exe:&Path,cwd:&Path,args:&[&str],inputs:Option<&inputs::Inputs>,
    check:&dyn Fn()->Result<()>)->Result<Running>{
    let output=||tempfile::tempfile().map_err(|_|FAILED);
    let (out,err)=(output()?,output()?);
    if let Some(_inputs)=inputs{
        #[cfg(windows)]{
            let child=Approved::Isolated(contained::launch(exe,args,_inputs,&out,&err,check)?);
            return Ok(Running{child,out,err})
        }
        #[cfg(not(windows))]return Err(ISOLATION)
    }
    let mut cmd=Command::new(exe);
    cmd.current_dir(cwd).args(args).stdin(Stdio::null()).stdout(out.try_clone().map_err(|_|FAILED)?)
        .stderr(err.try_clone().map_err(|_|FAILED)?).env_clear();
    for k in ["SystemRoot","WINDIR","TEMP","TMP","PATH","LANG","LC_ALL","PATHEXT"]{
        if let Some(value)=std::env::var_os(k){cmd.env(k,value);}
    }
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    check()?;
    Ok(Running{child:Approved::Host(cmd.spawn().map_err(|_|FAILED)?),out,err})
}

fn output(mut file:File,token:&str,n:usize)->Result<String>{
    file.rewind().map_err(|_|FAILED)?;
    let mut bytes=vec![];
    file.take(LIMIT+1).read_to_end(&mut bytes).map_err(|_|FAILED)?;
    if bytes.len() as u64>LIMIT{return Err(EXCESS)}
    let s=crate::redaction::clean(&String::from_utf8_lossy(&bytes),token);
    Ok(if s.chars().count()<=n{s}else{format!("{}\n…",s.chars().take(n).collect::<String>())})
}

fn stop_host(child:&mut Child)->Result<()>{
    let unconfirmed=(Code::INTERNAL_SERVER_ERROR,"명령 종료를 확인할 수 없습니다. 다시 실행하기 전에 확인하세요.");
    if child.try_wait().map_err(|_|unconfirmed)?.is_some(){return Ok(())}
    if child.kill().is_ok(){return child.wait().map(|_|()).map_err(|_|unconfirmed)}
    // Natural exit can race cancellation.
    if matches!(child.try_wait(),Ok(Some(_))){Ok(())}else{Err(unconfirmed)}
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
                match &mut child{
                    Approved::Host(h)=>stop_host(h)?,
                    #[cfg(windows)]Approved::Isolated(h)=>h.stop()?,
                }
                return Err(e)
            }
            let status=match &mut child{
                Approved::Host(h)=>h.try_wait().map_err(|_|FAILED)?,
                #[cfg(windows)]Approved::Isolated(h)=>h.status()?,
            };
            if let Some(code)=status{
                return Ok(json!({"ok":code.success(),"exitCode":code.code(),
                    "stdout":output(self.out,token,6000)?,"stderr":output(self.err,token,3000)?}))
            }
            std::thread::sleep(Duration::from_millis(35))
        }
    }
}

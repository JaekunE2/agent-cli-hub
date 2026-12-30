use super::*;
use std::{io::Seek,process::{Command,Stdio},time::Instant};
const FAIL:&str="승인된 도구가 실패했거나 실행 시간 또는 출력 한도를 초과했습니다.";
const LIMIT:u64=64*1024;

pub(super) fn run(tool:&Approved,src:&Path,input:&V,seconds:u64)->Result<String>{
    let mut data=tempfile::tempfile().map_err(|_|FAIL)?;
    data.write_all(input.to_string().as_bytes()).and_then(|_|data.rewind()).map_err(|_|FAIL)?;
    let mut out=tempfile::tempfile().map_err(|_|FAIL)?;
    store::directory(&tool.cwd)?;
    let mut command=Command::new(&tool.exe);
    command.env_clear().current_dir(&tool.cwd).env("LLM_WORKSPACE",&tool.cwd);
    for key in ["SystemRoot","WINDIR","TEMP","TMP","LANG"]{
        if let Some(value)=env::var_os(key){command.env(key,value);}
    }
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    if tool.meta["language"]=="python"{command.args(["-I","-B","-X","utf8"]);}
    let mut child=command.arg(src).stdin(data).stderr(Stdio::null())
        .stdout(out.try_clone().map_err(|_|FAIL)?).spawn().map_err(|_|FAIL)?;
    let start=Instant::now();
    loop{
        if let Some(status)=child.try_wait().map_err(|_|FAIL)?{
            if !status.success(){return Err(FAIL.into())}
            break
        }
        if start.elapsed()>=Duration::from_secs(seconds)||!out.metadata().is_ok_and(|m|m.len()<=LIMIT){
            if child.kill().is_ok(){let _=child.wait();}
            return Err(FAIL.into())
        }
        std::thread::sleep(Duration::from_millis(40));
    }
    out.rewind().map_err(|_|FAIL)?;
    let mut value=String::new();
    out.take(LIMIT+1).read_to_string(&mut value).map_err(|_|FAIL)?;
    if value.len()as u64>LIMIT{return Err(FAIL.into())}
    let clean=redaction::clean(&value,&env::var("CCD_TOKEN").unwrap_or_default());
    Ok(output::clean(&clean))
}

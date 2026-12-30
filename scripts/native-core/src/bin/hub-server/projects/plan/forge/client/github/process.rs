use super::*;
use std::{io::{Read,Seek,Write},process::{Command,Stdio},time::Instant};

pub(super) fn execute(mut cmd:Command,body:Option<String>)->Fetch<Page>{
    let mut input=tempfile::tempfile().map_err(|_|BAD)?;
    if let Some(data)=body{
        input.write_all(data.as_bytes()).map_err(|_|BAD)?;
        input.rewind().map_err(|_|BAD)?;
    }
    let mut output=tempfile::tempfile().map_err(|_|BAD)?;
    let mut child=cmd.stdin(input).stdout(output.try_clone().map_err(|_|BAD)?)
        .stderr(Stdio::null()).spawn().map_err(|_|AUTH)?;
    let start=Instant::now();
    loop{
        match child.try_wait(){
            Ok(Some(code)) if code.success()=>break,
            Ok(Some(_))=>return Err(AUTH),
            Ok(None) if start.elapsed()<Duration::from_secs(12)&&
                output.metadata().is_ok_and(|m|m.len()<=LIMIT as u64)=>{
                std::thread::sleep(Duration::from_millis(50));
            }
            _=>{
                if child.kill().is_ok(){let _=child.wait();}
                return Err(BAD)
            }
        }
    }
    let mut bytes=vec![];
    output.rewind().map_err(|_|BAD)?;
    output.take(LIMIT as u64+1).read_to_end(&mut bytes).map_err(|_|BAD)?;
    if bytes.len()>LIMIT{return Err(BAD)}
    decode(&bytes)
}

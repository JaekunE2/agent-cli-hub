use super::*;
use std::io::{Read,SeekFrom};

fn diagnose(mut input:std::fs::File)->Reply{
    let mut bytes=Vec::new();
    if let Ok(len)=input.seek(SeekFrom::End(0)){
        let _=input.seek(SeekFrom::Start(len.saturating_sub(8192)));
        let _=input.take(8192).read_to_end(&mut bytes);
    }
    let (code,message)=crate::structured::cli_failure(&String::from_utf8_lossy(&bytes));
    if code=="CLI_FAILED"{return failed()}
    let status=if code=="CLI_RATE_LIMIT"{StatusCode::TOO_MANY_REQUESTS}else{StatusCode::CONFLICT};
    (status,Json(json!({"code":code,"error":message,"delivery":"not-sent"})))
}

pub(super) fn wait(cmd:&mut Command,cancel:&AtomicBool,timeout:u64)->Result<(),Reply>{
    let stderr=tempfile::tempfile().map_err(|_|failed())?;
    cmd.stderr(stderr.try_clone().map_err(|_|failed())?);
    let mut child=cmd.spawn().map_err(|_|failed())?;
    let started=Instant::now();
    loop{
        match child.try_wait(){
            Ok(Some(code)) if code.success()=>return Ok(()),
            Ok(Some(_))=>return Err(diagnose(stderr)),
            Ok(None) if !cancel.load(Ordering::Relaxed)&&started.elapsed()<Duration::from_secs(timeout)=>std::thread::sleep(Duration::from_millis(60)),
            _=>{
                if child.kill().is_ok(){let _=child.wait();}
                return Err(failed())
            }
        }
    }
}
#[test]
fn masked_diagnosis(){
    let mut input=tempfile::tempfile().unwrap();
    writeln!(input,"401 fixture-message-must-not-escape").unwrap();
    let (_,Json(body))=diagnose(input);
    assert_eq!(body["code"],"CLI_AUTH");
    assert!(!body.to_string().contains("fixture-message"));
}

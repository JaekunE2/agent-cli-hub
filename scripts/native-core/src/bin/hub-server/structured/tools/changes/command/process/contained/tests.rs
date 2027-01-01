use super::*;
use std::io::{Read,Seek};
#[test]
fn profileless_probe_reads_staged_input_or_blocks_unsupported_startup(){
    let (mut out,err)=(tempfile::tempfile().unwrap(),tempfile::tempfile().unwrap());
    let exe=PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32").join("findstr.exe");
    assert!(exe.is_file());
    let mut data=inputs::Inputs::new();
    data.insert("sample.txt".into(),b"sample\r\n".to_vec());
    // This probe must not register a Windows profile during an ordinary build.
    let sid=directory::Identity::fresh().unwrap();
    let mut child=match start(&exe,&["sample","sample.txt"],&data,&out,&err,sid,None,&||Ok(())){
        Ok(child)=>child,
        Err(e)=>{
            assert_eq!(e,UNAVAILABLE);
            assert_eq!(out.metadata().unwrap().len(),0);
            assert_eq!(err.metadata().unwrap().len(),0);
            eprintln!("{}",e.1);
            return
        }
    };
    let start=Instant::now();
    loop{
        if let Some(status)=child.status().unwrap(){
            assert!(status.success(),"AppContainer command {status}");
            break
        }
        if start.elapsed()>Duration::from_secs(15){
            child.stop().unwrap();
            panic!("AppContainer command timeout");
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    let mut text=String::new();
    out.rewind().unwrap();
    out.read_to_string(&mut text).unwrap();
    assert_eq!(text.trim(),"sample");
}

#[test]
fn expired_before_creation_never_launches_or_registers(){
    let out=tempfile::tempfile().unwrap();
    let err=tempfile::tempfile().unwrap();
    let exe=PathBuf::from(std::env::var_os("SystemRoot").unwrap()).join("System32").join("findstr.exe");
    let sid=directory::Identity::fresh().unwrap();
    let mut data=inputs::Inputs::new();
    data.insert("sample.txt".into(),b"sample\r\n".to_vec());
    let result=start(&exe,&["sample","sample.txt"],&data,&out,&err,sid,None,
        &||Err(approval::EXPIRED));
    assert_eq!(result.err(),Some(approval::EXPIRED));
    assert_eq!(out.metadata().unwrap().len()+err.metadata().unwrap().len(),0);
}

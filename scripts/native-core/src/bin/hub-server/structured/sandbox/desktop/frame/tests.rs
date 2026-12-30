use super::*;

fn frame(c:&mut Link,seq:u32,n:u32){
    c.frame.rewind().unwrap();
    c.frame.write_all(&seq.to_le_bytes()).unwrap();
    c.frame.write_all(&n.to_le_bytes()).unwrap();
    c.frame.write_all(&[255,216,255,217]).unwrap();
}
#[test]
fn uses_original_handles_and_limits_frames(){
    let mut c=Link{token:"test".into(),seq:0,input:tempfile::tempfile().unwrap(),frame:tempfile::tempfile().unwrap(),
        closed:Arc::new(AtomicBool::new(false)),image:vec![],last:Instant::now()};
    frame(&mut c,1,4);
    let first=c.next(vec![],true,false).unwrap();
    assert_eq!(first.status(),Code::OK);
    c.input.rewind().unwrap();
    let cmd:V=serde_json::from_reader(&c.input).unwrap();
    assert_eq!(cmd["seq"],1);
    frame(&mut c,2,4);
    let next=c.next(vec![],false,true).unwrap();
    assert_eq!(next.status(),Code::NO_CONTENT);
    frame(&mut c,3,2097153);
    assert!(c.next(vec![],false,true).is_err());
}

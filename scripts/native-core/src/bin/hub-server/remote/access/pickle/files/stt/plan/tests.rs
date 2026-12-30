use super::*;
#[test]
fn require_gpu_queue_and_safe_literals(){
    let temp=tempfile::tempdir().unwrap();
    let py=temp.path().join("python.exe");
    std::fs::write(&py,b"not an executable").unwrap();
    let track=temp.path().join("audio.mp3");
    let plan=|b:&V|args(b,&track,temp.path(),temp.path());
    let a=plan(&json!({"stt":"auto","python":py,"sttLang":"ko"})).unwrap();
    assert_eq!(&a[..6],["gpu","run","--gpu","local","--mem","6G"]);
    assert!(a.iter().any(|s|s=="--foreground"));
    assert_eq!(a.last().unwrap(),"ko");
    assert!(plan(&json!({"stt":"off","python":py})).is_err());
    assert!(plan(&json!({"stt":"auto","python":py,"sttLang":"ko\narg"})).is_err());
    assert!(plan(&json!({"stt":"cmd /c test"})).is_err());
    let command=json!([py,"-m","example","{file}"]).to_string();
    let b=plan(&json!({"stt":command})).unwrap();
    assert_eq!(b.last().unwrap(),track.to_str().unwrap());
    assert!(b.contains(&"6G".into()))
}

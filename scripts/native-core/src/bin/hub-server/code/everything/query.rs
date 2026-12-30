use super::*;
use std::sync::{Arc,Mutex,OnceLock};
fn execute(mut cmd:Command)->Option<Vec<u8>>{
    static GATE:OnceLock<Arc<Mutex<()>>>=OnceLock::new();
    let gate=GATE.get_or_init(Default::default).clone();
    let (tx,rx)=std::sync::mpsc::sync_channel(1);
    std::thread::spawn(move||{
        let Ok(_lock)=gate.try_lock()else{return};
        if let Ok(out)=cmd.output(){
            if out.status.success()&&out.stdout.len()<=96*1024{let _=tx.send(out.stdout);}
        }
    });
    rx.recv_timeout(Duration::from_millis(2500)).ok()
}
pub(super) fn save(value:&str)->Result<()>{
    let value=value.trim();
    if !value.is_empty(){
        let path=Path::new(value);
        if !exe(path,"es.exe"){return Err(bad())}
        let mut cmd=command(path);
        cmd.arg("-get-everything-version");
        let ok=execute(cmd).and_then(|b|String::from_utf8(b).ok()).is_some_and(|s|{
            let mut v=s.trim().split('.');
            (2..=4).contains(&v.clone().count())&&v.all(|part|part.parse::<u32>().is_ok())
        });
        if !ok{return Err(fail(Code::CONFLICT,"Everything 실행 상태를 확인하세요."))}
    }
    files::atomic(&config()?,json!({"executable":value}).to_string().as_bytes()).map_err(|_|io())
}
pub(super) fn find(r:&Root,s:&str)->Option<V>{
    if r.remote||s.is_empty()||s.chars().any(char::is_control)||s.contains(['"','|','<','>',':','*','?']){return None}
    let mut cmd=command(&saved()?);
    let tmp=tempfile::tempdir().ok()?;
    let out=tmp.path().join("files.txt");
    cmd.arg("-path").arg(&r.dir).args(["/a-d","-full-path","-n","60","-utf8-bom","-export-txt"])
        .arg(&out).arg("-search").arg(s);
    execute(cmd)?;
    let bytes=files::read(&out,96*1024).ok()??;
    let body=std::str::from_utf8(&bytes).ok()?;
    let mut hits=Vec::new();
    for line in body.trim_start_matches('\u{feff}').lines(){
        if !Path::new(line).is_absolute(){continue}
        let Ok(f)=r.file(line)else{continue};
        if !f.rel.rsplit('/').next()?.to_lowercase().contains(s)||!plain(&f.full).is_some_and(|m|m.is_file()){continue}
        if !hits.contains(&f.rel){hits.push(f.rel)}
        if hits.len()==12{break}
    }
    (!hits.is_empty()).then(||json!({"ok":true,"files":hits,"engine":"everything"}))
}

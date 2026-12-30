use super::*;
use std::process::{Command,Stdio};
const FAIL:Failure=(Code::SERVICE_UNAVAILABLE,"정리 도구 실행에 실패했습니다. Python 경로와 작업 기록을 확인하세요.");
fn interpreter(c:&V)->Result<PathBuf>{
    let path=match text(&c["python"]){
        ""|"python"|"python3"=>PathBuf::from(text(&crate::remote::debug_python())),
        raw=>PathBuf::from(raw)
    };
    let name=path.file_name().and_then(|n|n.to_str()).ok_or(FAIL)?.to_ascii_lowercase();
    if !matches!(name.as_str(),"python.exe"|"python3.exe"|"python"|"python3")||!path.is_absolute()||
        !crate::history::files::plain(&path).is_some_and(|m|m.is_file()){return Err(FAIL)}
    Ok(path)
}

pub(super) fn call(c:&V,nas:bool,args:&[&str])->Result<V>{
    let root=std::env::current_dir().map_err(|_|IO)?;
    let dir=root.join("plugins/hub-cleanup");
    let script=dir.join(if nas{"nas_archive.py"}else{"cleanup.py"});
    if !files::directory(&dir).map_err(|_|FAIL)?||
        !crate::history::files::plain(&script).is_some_and(|m|m.is_file()){return Err(FAIL)}
    let mut cfg=if nas{archive::settings(c)?}else{c.clone()};
    if !nas&&cfg["artifact_stores"].is_null(){cfg["artifact_stores"]=json!([root.join("artifacts-store.json")])}
    for k in ["schedule","python","at","auto"]{cfg.as_object_mut().ok_or(IO)?.remove(k);}
    let path=root.join(DIR).join(if nas{"nas-archive-config.json"}else{"cleanup-config.json"});
    File::open(&path)?.save(&cfg)?;
    let mut cmd=Command::new(interpreter(c)?);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let result=cmd.args(["-I","-B","-X","utf8"]).arg(script).args(args).arg("--config").arg(path)
        .stdin(Stdio::null()).stderr(Stdio::null()).output().map_err(|_|FAIL)?;
    if !result.status.success()||result.stdout.len()>16*1024*1024{return Err(FAIL)}
    let line=result.stdout.split(|b|*b==b'\n').rev().find(|s|!s.trim_ascii().is_empty()).ok_or(FAIL)?;
    let v:V=serde_json::from_slice(line).map_err(|_|FAIL)?;
    if !v.is_object()||v["ok"]==false||!v["error"].is_null(){return Err(FAIL)}
    Ok(v)
}

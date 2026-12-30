use super::*;
mod request;
pub(super) use request::{status,restore};

pub(super) fn settings(c:&V)->Result<V>{
    let mut cfg=c["nasArchive"].clone();
    if !enabled(c){return Err(INVALID)}
    let path=std::env::current_dir().map_err(|_|IO)?.join(DIR).join("nas-archive");
    reports::folder()?;
    files::ensure(&path).map_err(|_|IO)?;
    cfg["state_dir"]=json!(path);
    for key in ["protect","hard_protect"]{
        cfg[key]=json!(rows(&c[key]).iter().chain(rows(&cfg[key])).collect::<Vec<_>>());
    }
    Ok(cfg)
}
pub(super) fn enabled(c:&V)->bool{
    let dest=&c["nasArchive"]["dest"];
    !text(dest).is_empty()||rows(dest).iter().any(|v|!text(v).is_empty())
}
pub(super) fn run(c:&V,s:&mut V,dry:bool,why:&str)->Result<V>{
    let mut result=worker::call(c,true,&[if dry{"plan"}else{"run"}])?;
    let path=reports::write(text(&result["report"]),"nas-archive")?;
    result["reportMd"]=reports::name(&json!(path));
    let count=rows(&result["units"]).len();
    s["archive"]=json!({"at":crate::usage::millis(),"dry":dry,"why":why,"ok":true,"units":count,
        "moved":result["moved_bytes"],"files":result["moved_files"],"plan":result["plan_bytes"],
        "failed":rows(&result["failed"]).len(),"report":result["reportMd"],"stopped":result["stopped"]});
    note(s,format!("NAS {} · {count}개 폴더",if dry{"검토"}else{"보관"}))?;
    Ok(result)
}
pub(super) fn approved(c:&V,s:&mut V,b:&V)->Result<V>{
    let plan=worker::call(c,true,&["plan"])?;
    if b["units"]!=plan["units"]||b["bytes"]!=plan["plan_bytes"]{return Err(INVALID)}
    run(c,s,false,"approved")
}

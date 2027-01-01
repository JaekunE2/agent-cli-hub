use super::*;
use std::io::{Read,Seek,SeekFrom};

// Only inspect the bounded tail of a selected session, never the full workspace.
pub(in crate::project_memory) fn stale(s:&Store,row:&V)->Option<bool>{
    let sid=text(&row["session"]);
    if !history::files::valid(sid)||!text(&row["preview"]).contains("\n작업 응답 · "){return None}
    let src=history::catalog::current(sid)?;
    let cwd=store::session_path(&history::catalog::preview(&src)?.cwd)?;
    if store::folder(&cwd)!=s.key{return None}
    let id=text(&row["id"]).get(..24)?;
    let mut file=src.file()?;
    let offset=file.metadata().ok()?.len().saturating_sub(384<<10);
    file.seek(SeekFrom::Start(offset)).ok()?;
    let mut bytes=vec![];
    file.take(384<<10).read_to_end(&mut bytes).ok()?;
    let mut selected=false;
    let mut paths=vec![];
    let mut info=history::parse::Info::default();
    for line in bytes.split(|&c|c==10){
        let Ok(e)=serde_json::from_slice::<V>(line)else{continue};
        if let Some(msg)=history::parse::event(src.agent,&e,&mut info,false,500){
            let ts=chrono::DateTime::parse_from_rfc3339(text(&msg["ts"])).ok()?.to_utc();
            if msg["role"]=="user"{
                if selected{break}
                selected=ts.to_rfc3339_opts(chrono::SecondsFormat::Millis,true).replace(':',"-")==id;
            }else if selected&&!paths.is_empty()&&turns::finished(src.agent,&e){
                let at=ts.timestamp_millis() as u64;
                return Some(paths.iter().any(|p:&String|changed(&cwd,p,at)!=Some(false)))
            }
        }
        if !selected{continue}
        let p=&e["payload"];
        if p["type"]=="patch_apply_end"&&p["success"]==true{
            paths.extend(p["changes"].as_object()?.keys().take(21).cloned());
        }
        for part in e["message"]["content"].as_array().into_iter().flatten(){
            if matches!(text(&part["name"]),"Write"|"Edit"|"MultiEdit"|"NotebookEdit"){
                paths.push(text(&part["input"]["file_path"]).to_owned())
            }
        }
        if paths.len()>20{return Some(true)}
    }
    None
}
fn changed(cwd:&Path,name:&str,at:u64)->Option<bool>{
    let path=files::absolute(cwd.join(name).to_str()?).ok()?;
    if !path.starts_with(cwd)||!files::directory(path.parent()?).ok()?{return Some(true)}
    let meta=history::files::plain(&path)?;
    Some(!meta.is_file()||library::scan::mtime(&meta)>at)
}

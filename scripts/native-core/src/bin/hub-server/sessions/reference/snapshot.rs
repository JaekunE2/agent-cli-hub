use super::*;
use std::{fs,io::{Read,Write},path::{Path,PathBuf}};
use sha2::{Sha256,Digest};
fn file(body:&str)->String{format!("session-ref-{}.md",crate::hex(&Sha256::digest(body.as_bytes())[..12]))}
fn target(name:&str)->Result<PathBuf>{
    let path=std::env::current_dir().map_err(|_|IO)?.join("data").join("project-prompts").join(name);
    disk::File::open(&path)?;
    Ok(path)
}
fn load(path:&Path)->Result<String>{
    let size=files::plain(path).filter(|m|m.is_file()&&m.len()<=LIMIT as u64).ok_or(MISSING)?.len();
    let mut body=String::new();
    fs::File::open(path).and_then(|f|f.take(size+1).read_to_string(&mut body)).map_err(|_|MISSING)?;
    if size!=body.len() as u64{return Err(MISSING)}
    Ok(body)
}
pub(super) fn write(id:&str,body:String)->Result<PathBuf>{
    let _claim=erase::claim(id).ok_or(CONFLICT)?;
    visible(id)?;
    let name=file(&body);
    let path=target(&name)?;
    let dir=path.parent().ok_or(IO)?;
    fs::create_dir_all(dir).map_err(|_|IO)?;
    let mut tmp=tempfile::NamedTempFile::new_in(dir).map_err(|_|IO)?;
    tmp.write_all(body.as_bytes()).and_then(|_|tmp.as_file().sync_all()).map_err(|_|IO)?;
    if tmp.persist_noclobber(&path).is_err()&&load(&path)?!=body{return Err(CONFLICT)}
    Ok(path)
}
pub(super) fn title(id:&str,p:&policy::Policy)->Result<V>{
    use crate::history::catalog;
    let src=catalog::lookup(id).ok_or(MISSING)?;
    let info=catalog::preview(&src).ok_or(MISSING)?;
    Ok(json!({"sessionId":id,"ok":true,"title":p.title(id,&info)}))
}
pub(super) fn read(q:&Params,remote:bool)->Result<V>{
    let name=q["name"].to_ascii_lowercase();
    let digest=name.strip_prefix("session-ref-").and_then(|s|s.strip_suffix(".md")).ok_or(MISSING)?;
    if digest.len()!=24||!digest.bytes().all(|c|c.is_ascii_hexdigit()){return Err(MISSING)}
    let body=load(&target(&name).map_err(|_|MISSING)?)?;
    if file(&body)!=name{return Err(MISSING)}
    let mut lines=body.lines();
    if lines.next()!=Some("# 세션 참조"){return Err(MISSING)}
    let id=lines.next().and_then(|s|s.strip_prefix("- 원본 세션 ID: ")).ok_or(MISSING)?;
    let p=visible(id)?;
    let title=policy::custom(&p.branches["titles"][id]).or_else(||lines.next()?.strip_prefix("- 원본 제목: ")).unwrap_or("");
    let mut out=json!({"ok":true,"title":title,"sessionId":id});
    if !q.get("meta").is_some_and(|s|s=="1"){
        out["content"]=if remote{json!(markdown::remote(&body))}else{V::String(body)};
    }
    Ok(out)
}

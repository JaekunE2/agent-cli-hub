use super::*;
use crate::{library::files,schedule::storage::digest};
use std::{fs,sync::{LazyLock,Mutex},collections::HashMap};
mod read;
const MAX:usize=512*1024;
const ALLOWED:[&str;4]=["AGENTS.md","CLAUDE.md","GEMINI.md",".cursorrules"];
const DENY:&str="RULE_DENIED";
const CHANGED:&str="RULE_CHANGED";
// Older clients send no revision. Keep only the content digest from the last read.
static READ:LazyLock<Mutex<HashMap<String,String>>>=LazyLock::new(Default::default);
fn remember(key:String,stamp:String){
    if let Ok(mut cache)=READ.lock(){
        if cache.len()>4096{cache.clear()}
        cache.insert(key,stamp);
    }
}
fn valid(rel:&str)->bool{
    if ALLOWED.contains(&rel){return true}
    let Some(name)=rel.strip_prefix(".cursor/rules/")else{return false};
    let Some((base,ext))=name.rsplit_once('.')else{return false};
    !base.is_empty()&&!name.contains("..")&&name.len()<=255&&matches!(ext.to_ascii_lowercase().as_str(),"md"|"mdc")&&
        name.bytes().all(|c|c.is_ascii_alphanumeric()||b"._-".contains(&c))
}
pub fn run(cwd:&str,b:Option<&V>)->Result<V>{
    static LOCK:Mutex<()>=Mutex::new(());
    let _g=LOCK.lock().map_err(|_|IO)?;
    let dir=folder::inspect(cwd).ok_or(BAD)?;
    let root=Path::new(text(&dir["path"]));
    if files::directory(root)!=Ok(true){return Err(BAD)}
    let Some(b)=b else{return read::all(root,&dir)};
    let rel=text(&b["path"]).replace('\\',"/");
    if !valid(&rel){return Err(INVALID)}
    let body=b["content"].as_str().ok_or(INVALID)?.as_bytes();
    if body.len()>MAX{return Err("RULE_TOO_LARGE")}
    if rel.starts_with(".cursor/"){
        for p in [".cursor",".cursor/rules"]{files::ensure(&root.join(p)).map_err(|_|DENY)?;}
    }
    let path=root.join(&rel);
    let key=format!("{}:{rel}",dir["identity"]);
    let old=files::read(&path,MAX).map_err(|_|DENY)?;
    let seen=READ.lock().map_err(|_|IO)?.get(&key).cloned();
    let expected=b["revision"].as_str().or(seen.as_deref());
    if old.as_deref().map(digest).as_deref()!=expected{return Err(CHANGED)}
    folder::current(&dir).ok_or(CHANGED)?;
    if let Some(bytes)=old{files::edit(&path,body,&bytes)}else{files::create(&path,body)}.map_err(|_|DENY)?;
    let stamp=digest(body);
    remember(key,stamp.clone());
    Ok(json!({"ok":true,"cwd":root,"path":rel,"size":body.len(),"revision":stamp}))
}

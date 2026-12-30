use super::*;
use std::io::{BufRead,BufReader,Read,Write};
use tempfile::NamedTempFile;
mod index;
mod meta;
fn first_codex_user(raw:&[u8])->Option<String>{
    let head=String::from_utf8_lossy(&raw[..raw.len().min(512)]);
    if !head.contains("response_item")||!head.contains("\"user\""){return None}
    let row=serde_json::from_slice::<V>(raw).ok()?;
    let p=&row["payload"];
    if row["type"]!="response_item"||p["type"]!="message"||p["role"]!="user"{return None}
    let s=super::super::parse::content(&p["content"]);
    let t=s.trim();
    (!t.is_empty()).then(||t.chars().take(500).collect())
}
fn target(s:&Snapshot,id:&str,cwd:&str)->Option<PathBuf>{
    if s.src.agent=="claude"{
        let mut dir=s.src.path.parent()?.to_owned();
        if s.cwd!=cwd{
            let name=cwd.chars().map(|c|if c.is_ascii_alphanumeric(){c}else{'-'}).collect::<String>();
            dir=s.src.root.join("projects").join(name);
            paths::ensure(&dir).ok()?;
        }
        return Some(dir.join(format!("{id}.jsonl")))
    }
    let now=chrono::Utc::now();
    let mut folder=s.src.root.join("sessions");
    for part in now.format("%Y/%m/%d").to_string().split('/'){
        folder.push(part);
        paths::ensure(&folder).ok()?;
    }
    Some(folder.join(format!("rollout-{}-{id}.jsonl",now.format("%Y-%m-%dT%H-%M-%S"))))
}
pub(super) fn new_file(s:&Snapshot,q:&Input,id:&str,cwd:&str,title:&str)->Option<Source>{
    let path=target(s,id,cwd)?;
    let parent=path.parent()?;
    if !paths::directory(parent).ok()?||!s.unchanged(){return None}
    let mut file=NamedTempFile::new_in(parent).ok()?;
    let len=if q.mode=="fork"{s.end}else{s.pos};
    let mut r=BufReader::new(s.src.file()?.take(len));
    let mut raw=vec![];
    let mut bytes=0;
    let mut first=true;
    let mut first_user=String::new();
    while bytes<len{
        raw.clear();
        let n=(&mut r).take(8*1024*1024).read_until(b'\n',&mut raw).ok()?;
        if n==0||!raw.ends_with(b"\n"){return None}
        bytes+=n as u64;
        if s.src.agent=="codex"&&!first&&first_user.is_empty(){
            if let Some(msg)=first_codex_user(&raw){first_user=msg}
        }
        meta::copy(&mut file,&raw,s,id,cwd,first)?;
        first=false;
    }
    if s.src.agent=="claude"{
        writeln!(file,"{}",json!({"type":"custom-title","customTitle":title,"sessionId":id,"cwd":cwd})).ok()?
    }else if first{return None}
    file.as_file().sync_all().ok()?;
    if !s.unchanged()||!paths::directory(parent).ok()?{return None}
    let mtime=file.persist_noclobber(&path).ok()?.metadata().ok()?.modified().ok()?;
    if s.src.agent=="codex"{
        let first_user_msg=if first_user.is_empty(){title}else{&first_user};
        index::register(&s.src.root,id,&path,cwd,title,first_user_msg);
    }
    Some(Source{id:id.into(),root:s.src.root.clone(),agent:s.src.agent,mtime,path})
}

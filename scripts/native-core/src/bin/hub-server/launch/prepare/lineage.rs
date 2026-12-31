use super::*;
use crate::history::{catalog,files as source,policy};
use std::io::{BufRead,BufReader,Read};

fn contains(dir:&Path,suffix:&str,left:u8,limit:&mut usize)->bool{
    if !source::plain(dir).is_some_and(|m|m.is_dir()){return false}
    let Ok(entries)=std::fs::read_dir(dir)else{return false};
    for entry in entries.flatten(){
        if *limit==0{break}
        *limit-=1;
        let name=entry.file_name().to_string_lossy().to_ascii_lowercase();
        if left>0&&name.bytes().all(|n|n.is_ascii_digit())&&contains(&entry.path(),suffix,left-1,limit){
            return true
        }
        if name.starts_with("rollout-")&&name.strip_suffix(".zst").unwrap_or(&name).ends_with(suffix)&&
            source::plain(&entry.path()).is_some_and(|m|m.is_file()&&m.len()>0){return true}
    }
    false
}
pub(in crate::launch) fn available(id:&str)->Option<bool>{
    let src=catalog::current(id)?;
    let mut line=vec![];
    BufReader::new(src.file()?.take(256*1024)).read_until(b'\n',&mut line).ok()?;
    let head:V=serde_json::from_slice(&line).ok()?;
    let p=&head["payload"];
    if head["type"]!="session_meta"||p["id"]!=id&&p["session_id"]!=id{return None}
    if p["history_mode"]!="paginated"||p["history_base"].is_null(){return Some(true)}
    let base=text(&p["history_base"]["thread_id"]);
    if !source::valid(base)||id.eq_ignore_ascii_case(base)||policy::read()?.hidden.contains(base){return None}
    if catalog::cached().is_some_and(|list|list.files.iter().any(|s|
        s.id==base&&s.agent=="codex"&&s.root==src.root&&s.file().is_some_and(|f|f.metadata().is_ok_and(|m|m.len()>0)))){
        return Some(true)
    }
    let mut limit=100_000;
    let suffix=format!("-{}.jsonl",base.to_ascii_lowercase());
    Some(["sessions","archived_sessions"].iter().any(|k|contains(&src.root.join(k),&suffix,3,&mut limit)))
}
pub(crate) fn verify(id:&str)->Result<(),Reply>{
    if available(id)==Some(true){return Ok(())}
    Err(error("CODEX_SOURCE_MISSING","Codex 분기 대화의 원본을 확인하지 못했습니다. 원래 계정과 보관된 대화 파일을 확인하세요."))
}

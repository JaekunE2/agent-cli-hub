use super::*;
use std::io::{Read,Seek,SeekFrom};
const CAP:u64=256*1024;
pub(super) fn collect(id:&str,cwd:&str,since:i64,out:&mut BTreeSet<String>)->Option<bool>{
    let src=catalog::current(id)?;
    let ms=src.mtime.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as i64;
    if ms<since||!matches!(src.agent,"codex"|"claude"){return None}
    let dir=catalog::preview(&src)?.cwd;
    if !dir.is_empty()&&Path::new(&dir)!=Path::new(cwd){return None}
    let mut f=src.file()?;
    let at=f.metadata().ok()?.len().saturating_sub(CAP);
    f.seek(SeekFrom::Start(at)).ok()?;
    let mut buf=Vec::new();
    f.take(CAP).read_to_end(&mut buf).ok()?;
    let mut done=BTreeSet::new();
    let mut lines=buf.split(|b|*b==10);
    if at>0{lines.next();}
    for line in lines.rev(){
        let Ok(e)=serde_json::from_slice::<V>(line)else{continue};
        let Ok(stamp)=chrono::DateTime::parse_from_rfc3339(text(&e["timestamp"]))else{continue};
        if stamp.timestamp_millis()<since{continue}
        let p=&e["payload"];
        if since>0&&e["type"]=="event_msg"&&p["type"]=="user_message"{break}
        if e["type"]=="event_msg"&&p["type"]=="patch_apply_end"&&p["success"]==true{
            if let Some(paths)=p["changes"].as_object(){
                for k in paths.keys().filter(|k|k.len()<2048).take(128){out.insert(k.clone());}
            }
        }
        if e["isSidechain"]==true{continue}
        for b in list(&e["message"]["content"]){
            let key=text(&b["tool_use_id"]);
            if b["type"]=="tool_result"&&b["is_error"]!=true&&!key.is_empty(){done.insert(key.to_owned());}
            if b["type"]=="tool_use"&&done.contains(text(&b["id"]))&&
                matches!(text(&b["name"]),"Write"|"Edit"|"MultiEdit"|"NotebookEdit"){
                let name=text(&b["input"]["file_path"]);
                if !name.is_empty()&&name.len()<=2048{out.insert(name.to_owned());}
            }
        }
    }
    Some(at>0)
}

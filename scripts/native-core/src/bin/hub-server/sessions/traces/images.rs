use super::*;
use std::{sync::LazyLock,io::{Read,Seek,SeekFrom},collections::VecDeque};

static IMAGE:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
    r#"(?i)[a-z]:[\\/][^\s"'\x60<>]+\.(?:png|jpe?g|webp|gif)"#).unwrap());
pub(super) fn read(src:&files::Source,remote:bool)->Option<Vec<V>>{
    if !matches!(src.agent,"claude"|"codex"){return None}
    let mut f=src.file()?;
    let len=f.metadata().ok()?.len();
    let start=len.saturating_sub(512*1024);
    f.seek(SeekFrom::Start(start)).ok()?;
    let mut tail=vec![];
    f.take(len-start).read_to_end(&mut tail).ok()?;
    let mut out=VecDeque::new();
    for line in tail.split(|&b|b==b'\n').skip(usize::from(start>0)){
        let Ok(row)=serde_json::from_slice::<V>(line)else{continue};
        let ts=chrono::DateTime::parse_from_rfc3339(text(&row["timestamp"])).map_or(0,|t|t.timestamp_millis());
        let msg=if src.agent=="claude"{&row["message"]}else{&row["payload"]};
        for blk in list(&msg["content"]){
            match text(&blk["type"]){
                "image"|"input_image"=>{
                    let mime=text(&blk["source"]["media_type"]);
                    let kind=match mime{"image/jpeg"|"image/png"|"image/webp"|"image/gif"=>mime,_=>"image"};
                    out.push_back(json!({"mediaType":kind,"ts":ts}))
                }
                "text"|"input_text"|"output_text"=>{
                    for m in IMAGE.find_iter(text(&blk["text"])).take(6){
                        let item=if remote{json!({"mediaType":"image","ts":ts})}
                            else{json!({"path":cut(m.as_str(),512),"ts":ts})};
                        out.push_back(item)
                    }
                }
                _=>{}
            }
            while out.len()>20{out.pop_front();}
        }
    }
    Some(out.into())
}

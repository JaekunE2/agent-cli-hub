use super::*;
use std::{fs,path::Path,io::Read};
const BAD:&str="이벤트 기록을 확인하세요.";
pub fn read(path:&Path)->Result<Option<V>>{
    const MAX:u64=16*1024*1024;
    let meta=match fs::symlink_metadata(path){
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>return Ok(None),
        m=>m.map_err(|_|BAD)?
    };
    #[cfg(windows)]{
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes()&0x400!=0{return Err(BAD)}
    }
    if !meta.is_file()||meta.len()>MAX{return Err(BAD)}
    let mut bytes=Vec::new();
    if fs::File::open(path).map_err(|_|BAD)?.take(MAX+1).read_to_end(&mut bytes).map_err(|_|BAD)? as u64>MAX{return Err(BAD)}
    serde_json::from_slice(&bytes).map(Some).map_err(|_|BAD)
}
pub fn queue(port:u16)->String{
    if port==7777{"gpu-queue.json".into()}else{format!("gpu-queue-{port}.json")}
}
pub fn values(event:&str,data:&V)->Result<Vec<String>>{
    let gpu=event=="gpu";
    if !gpu&&event!="chbook"{return Err(BAD)}
    let rows=data[if gpu{"tickets"}else{"inbox"}].as_array().ok_or(BAD)?;
    let mut out=vec![];
    for row in rows{
        let id=text(&row["id"]);
        if gpu{
            if row["status"]!="released"||row["exitCode"]!=0{continue}
            let Some(at)=row["endedAt"].as_u64().filter(|n|*n>0)else{continue};
            if !id.is_empty()&&id.len()<=128&&id.bytes().all(|b|b.is_ascii_alphanumeric()||b==b'-'){
                out.push(format!("{id}/{at}"))
            }
        }else if row["type"]=="request"&&!yes(&row["resolved"])&&id.len()==32&&id.bytes().all(|c|c.is_ascii_hexdigit()){
            out.push(id.to_owned())
        }
    }
    if out.len()>2000{return Err(BAD)}
    Ok(out)
}

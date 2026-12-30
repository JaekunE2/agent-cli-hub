use super::*;
use std::{path::Path,fs,io::Write};
mod view;
mod file;

pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    let drive=a.or("drive","gx10");
    let sub=if a.pos(1).is_empty(){"ls"}else{a.pos(1)};
    let rel=a.pos(2).strip_prefix("drive:").unwrap_or(a.pos(2));
    let next=a.pos(3).strip_prefix("drive:").unwrap_or(a.pos(3));
    let endpoint=|op:&str|format!("/api/netdrive/{op}?d={}",encode(drive));
    if rel.is_empty()&&!matches!(sub,"ls"|"info"|"jobs"){return Err("드라이브 경로가 필요합니다.".into())}
    let data=match sub{
        "ls"=>c.get(&format!("{}&path={}",endpoint("list"),encode(rel))).await?,
        "find"=>c.get(&format!("{}&path={}&q={}",endpoint("search"),encode(a.get("in")),encode(rel))).await?,
        "jobs"|"info"=>c.get(&endpoint(sub)).await?,
        "job-status"=>{
            let mut b=json!({"path":rel,"state":next});
            for k in ["msg","rename"]{if a.has(k){b[k]=json!(a.need(k)?)}}
            c.post(&endpoint("job/status"),b).await?
        }
        "mkdir"|"rm"=>c.post(&endpoint(if sub=="rm"{"delete"}else{sub}),json!({"path":rel})).await?,
        "mv"=>c.post(&endpoint("move"),json!({"from":rel,"to":next})).await?,
        "stat"=>{
            let normalized=rel.replace('\\',"/");
            let (parent,name)=normalized.rsplit_once('/').unwrap_or(("",&normalized));
            let entries=c.get(&format!("{}&path={}",endpoint("list"),encode(parent))).await?;
            list(&entries["entries"]).iter().find(|e|e["name"]==name).cloned().ok_or("파일을 찾을 수 없습니다.")?
        }
        "get" if next.is_empty()=>c.post("/api/drive-fetch",json!({"path":rel,"d":drive})).await?,
        "get"|"cat"=>return file::read(c,a,drive,rel).await,
        "put"=>return file::upload(c,a,drive).await,
        _=>return Err("ccd drive ls|find|stat|cat|get|put|info|jobs|job-status|mkdir|mv|rm".into())
    };
    view::show(a,sub,&data);
    Ok(())
}

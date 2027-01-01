use super::*;
use crate::plugins::memory_transcripts::{read,enabled,Selector};
mod ledger;
mod search;
use ledger::{Ledger,project};
const LIMIT:usize=16;
const UNAVAILABLE:&str="녹취 파일과 프로젝트·세션 권한을 확인하세요.";

pub(in crate::project_memory) fn transcript_link(s:&Store,b:&V)->Output{
    let scope=Scope::new(s,b)?;
    let sid=scope.sid;
    let op=text(&b["op"]);
    let active=enabled()&&auto::available(s)&&(sid.is_empty()||scope.current(sid));
    let id=project(&scope,b);
    if op=="list"&&(!active||id.is_none()){return Ok(json!({"available":false,"links":[]}))}
    let project=id.ok_or(UNAVAILABLE)?;
    if op!="list"&&(sid.is_empty()||b["projectId"]!=project){return Err(UNAVAILABLE.into())}
    let mut db=Ledger::load(s,project)?;
    let mut out=json!({"available":true,"projectId":db.project});
    match op{
        "list"=>{
            let mut links=vec![];
            let partial=db.visit(&scope,|row,_|links.push(json!({"id":row["id"],"date":row["date"]})),
                Instant::now()+Duration::from_millis(650))?;
            out["links"]=V::Array(links);
            out["partial"]=json!(partial);
        }
        "add" if active&&b["consent"]==true=>{
            let date=text(&b["date"]);
            let file=read(date,Selector::Name(text(&b["name"]))).ok_or(UNAVAILABLE)?;
            let same=|row:&V|row["session"]==sid&&row["date"]==date&&row["file"]==file.file;
            if let Some(row)=db.rows.iter().find(|r|same(r)&&r["revision"]==file.revision){
                out["id"]=row["id"].clone();
                return Ok(out)
            }
            db.rows.retain(|r|!same(r));
            if db.rows.len()>=LIMIT{return Err("프로젝트당 녹취를 16개까지 연결할 수 있습니다.".into())}
            out["id"]=json!(uuid()?);
            db.rows.push(json!({"id":out["id"],"session":sid,"date":date,"file":file.file,"revision":file.revision}));
            db.save()?;
        }
        "remove"=>{
            let n=db.rows.len();
            db.rows.retain(|r|r["session"]!=sid||r["id"]!=b["id"]);
            if n==db.rows.len(){return Err(UNAVAILABLE.into())}
            db.save()?;
        }
        _=>return Err(UNAVAILABLE.into())
    }
    Ok(out)
}

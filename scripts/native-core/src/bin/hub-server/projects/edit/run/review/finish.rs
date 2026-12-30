use super::*;
use crate::projects::plan::snapshot::runs;
mod outcome;
fn verify(job:&Job,p:&V,j:usize,v:&V)->std::result::Result<runs::Pending,Reply>{
    if !job.matches(p,j){return Err(changed())}
    let t=&p["tasks"][j];
    baseline::review(p,t).ok_or_else(changed)?;
    let root=writer::folder(p,t).ok_or_else(changed)?;
    let stamp=approved::capture(root.to_str().ok_or_else(changed)?,std::slice::from_ref(t)).ok_or_else(changed)?;
    if stamp!=v["stamp"]||evidence::checks::gate(p,t).ok_or_else(changed)?!=v["behavior"]{return Err(changed())}
    if v["verdict"]!="APPROVE"||!text(&t["worktreePath"]).is_empty()||t["lastRun"]["fileRunId"].is_null(){
        return Ok(vec![])
    }
    let body=json!({"id":p["id"],"revision":p["revision"],"tasks":[{"id":t["id"],"stage":"done"}]});
    runs::fetch("/api/projects",&body)
}
pub(super) fn apply(h:&Hub,job:&Job,res:Output)->Output{
    let (_,raw)=transaction::open().map_err(deny)?;
    let (i,j)=record::find(&raw,&job.who).map_err(deny)?;
    let checked=res.and_then(|mut v|{
        let p=&raw["projects"][i];
        let t=&p["tasks"][j];
        let pending=verify(job,p,j,&v)?;
        if v["verdict"]=="APPROVE"&&!text(&t["worktreePath"]).is_empty(){
            v["mergeTarget"]=integrate::approved(p,t,&v["stamp"]).unwrap_or_default()
        }
        Ok((v,pending))
    });
    let guard=sessions::WRITE.write().map_err(|_|deny(IO))?;
    let (file,mut d)=transaction::open().map_err(deny)?;
    let (i,j)=record::find(&d,&job.who).map_err(deny)?;
    let p=&mut d["projects"][i];
    let t=&p["tasks"][j];
    if t["reviewRun"]["id"]!=job.who["reviewId"]||t["reviewStatus"]!="reviewing"{return Err(changed())}
    let (v,pending)=match checked{
        Ok((v,done)) if job.matches(p,j)=>(v,done),
        Ok(_)=>(outcome::failure(changed()),vec![]),
        Err(e)=>(outcome::failure(e),vec![])
    };
    let response=outcome::apply(&mut p["tasks"][j],v);
    runs::complete(p,&pending).ok_or_else(changed)?;
    let project=p.clone();
    record::save(h,file,d,i).map_err(deny)?;
    for (_,dir) in pending{let _=dir.keep();}
    drop(guard);
    if response["reviewStatus"]=="rejected"{crate::projects::plan::collab::discuss(h,&project,&project["tasks"][j])}
    auto::trigger(h.clone(),&project);
    Ok(response)
}

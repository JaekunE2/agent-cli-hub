use super::*;
mod cache;
mod snapshot;
#[cfg(test)]mod tests;
static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
fn eligible(p:&V,t:&V)->bool{
    p["earlyChecks"]==true&&t["reviewPaused"]!=true&&t["reviewStatus"]!="awaiting-input"&&
    !text(&t["worktreePath"]).is_empty()&&t["lastRun"]["runId"].is_string()&&
    t["lastRun"]["startedAt"].is_number()&&!rows(&t["checks"]).is_empty()
}
// The existing scope watcher already verified folder ownership and read the changed names.
pub(in crate::projects::edit::run) fn schedule(h:&Hub,p:&V,t:&V,base:&V,names:&[String])->Option<()>{
    if !eligible(p,t)||*h.stop.borrow()||LIMIT.available_permits()==0{return None}
    let target=target::plan(p,t)?.0.into_iter().next()?;
    if !matches!(text(&target["agent"]),"local"|"claude-api"|"codex"|"claude"|"agy"){return None}
    let key=snapshot::basis(p,t,&target,base["workHead"].as_str()?);
    let ev=snapshot::collect(p,t,names,&key,&h.auth.token)?;
    for part in batches::parts(&ev.items,batches::limit(p)){
        let permit=LIMIT.try_acquire().ok()?;
        let body=prompt::make(&ev,&part,&h.auth.token);
        let mut items=part.iter().map(|&i|ev.items[i].clone()).collect::<Vec<_>>();
        let keys=items.iter().map(|r|text(&r["fingerprint"]).to_owned()).collect::<Vec<_>>();
        let Some(tx)=cache::reserve(&keys)else{continue};
        let h=h.clone();
        let choice=target.clone();
        tokio::spawn(async move{
            let _permit=permit;
            if *h.stop.borrow(){return}
            let all=(0..items.len()).collect::<Vec<_>>();
            for row in &mut items{row["startedAt"]=json!(now())}
            let result=engine::call::ask(h.clone(),&choice,body).await.ok()
                .and_then(|v|verdict::apply(&mut items,&all,v,&h.auth.token));
            let pass=result.is_some_and(|r|r["verdict"]=="APPROVE")&&items.iter().all(|r|r["reusable"]==true);
            let _=tx.send(Some(if pass{V::Array(items)}else{V::Null}));
        });
    }
    Some(())
}
pub(super) async fn reuse(job:&Job,target:&V,ev:&mut evidence::Evidence){
    if !eligible(&job.p,job.task()){return}
    let Some(head)=text(&ev.stamp["head"]).lines().nth(1)else{return};
    let key=snapshot::basis(&job.p,job.task(),target,head);
    cache::reuse(ev,&key).await;
}

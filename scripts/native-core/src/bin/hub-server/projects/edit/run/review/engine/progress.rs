use super::*;
pub(super) async fn write(h:&Hub,job:&Arc<Job>,v:&V,items:&[V],attempt:usize,reason:&str)->std::result::Result<(),Reply>{
    let job=job.clone();
    let h=h.clone();
    let count=items.iter().filter(|r|r["verdict"].is_string()).count();
    let note=if items.is_empty(){"결과 검토 중".to_owned()}else{format!("세부 검증 {count}/{}",items.len())};
    let verification=json!({"items":items,"adaptive":true,"groups":batches::parts(items,batches::limit(&job.p)).len()});
    let mut target=view::pick(v,"agent model effort");
    target["selectionReason"]=json!(reason);
    target["fallbackCount"]=json!(attempt);
    spawn_blocking(move||{
        let _guard=sessions::WRITE.write().map_err(|_|deny(IO))?;
        let (file,mut data)=transaction::open().map_err(deny)?;
        let (i,j)=record::find(&data,&job.who).map_err(deny)?;
        let p=&mut data["projects"][i];
        if !job.matches(p,j){return Err(changed())}
        let t=&mut p["tasks"][j];
        t["reviewNote"]=json!(note);
        t["reviewRun"]["target"]=target.clone();
        t["reviewRun"]["fallbackCount"]=json!(attempt);
        t["reviewRun"]["verification"]=verification;
        t["reviewExecution"]=target;
        record::save(&h,file,data,i).map_err(deny)
    }).await.map_err(|_|deny(IO))?
}

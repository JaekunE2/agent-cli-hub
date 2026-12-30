use super::*;
fn db()->Result<(File,V)>{
    let dir=std::env::current_dir().map_err(|_|IO)?.join(ROOT);
    paths::ensure(&dir)?;
    let f=File::open(dir.join("state.json"))?;
    let s=f.read()?.unwrap_or(json!({"runs":{}}));
    if !s["runs"].is_object(){return Err(IO)}
    Ok((f,s))
}
pub(in crate::plugins::calls) fn history()->Result<V>{
    let mut s=db()?.1;
    let idle=ACTIVE.try_lock().is_ok();
    if idle{
        for row in s["runs"].as_object_mut().ok_or(IO)?.values_mut(){
            if row["status"]=="running"{
                row["status"]=json!("error");
                row["error"]=json!("이전 작업이 중단됐습니다. 결과를 확인하세요.");
            }
        }
    }
    Ok(s["runs"].take())
}
pub(super) fn accept(day:&str,scheduled:bool)->Result<()>{
    let (f,mut s)=db()?;
    if scheduled{
        if s["lastScheduled"]==day{return Err(CONFLICT)}
        s["lastScheduled"]=json!(day)
    }
    s["runs"][day]=json!({"status":"running","at":crate::usage::millis(),"steps":[]});
    f.save(&s)
}
pub(super) fn finish(day:&str,stage:&str,outcome:Result<()>)->Result<()>{
    let (f,mut s)=db()?;
    let record=&mut s["runs"][day];
    if record["status"]!="running"{return Err(CONFLICT)}
    let ok=outcome.is_ok();
    let error=outcome.err().map(|e|format!("{stage} · {}",e.1));
    record["steps"]=json!([{"step":stage,"ok":ok,"note":error}]);
    record["status"]=json!(if ok{"done"}else{"error"});
    record["endedAt"]=json!(crate::usage::millis());
    record["error"]=json!(error);
    f.save(&s)
}

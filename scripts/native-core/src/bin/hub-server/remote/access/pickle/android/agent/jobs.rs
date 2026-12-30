use super::*;
pub(in super::super) fn jobs(c:&Bridge)->Result<Vec<V>>{
    let all=RUNNING.lock().map_err(|_|IO)?;
    Ok(all.iter().rev().filter(|r|r.matches(c)).map(|r|r.read(0)).collect())
}
pub(in super::super) fn cancel(id:&str){
    if let Ok(all)=RUNNING.lock(){
        for r in all.iter().filter(|r|r.dev==id&&!*r.done.borrow()){r.stop.send_replace(true);}
    }
}
pub(in super::super) fn schedule(h:&Hub,c:Bridge,b:V)->Result<Response>{
    let model=json!({"id":"batch","model":"sequence","external":false});
    let mut params=json!({"steps":b["steps"],"final":"none","delay_ms":b["delay_ms"],
        "max_steps":rows(&b["steps"]).len(),"timeout_s":b["timeout_s"]});
    if params["steps"].as_array().is_none_or(Vec::is_empty){return Err(INVALID)}
    let name=clean(text(&b["name"]),60);
    if !name.is_empty()&&!guard::secret_text(&name){params["name"]=name.into()}
    start_run(h,c,params,model,"기기 순서 작업".into(),true)
}
pub(super) async fn perform(run:&Run,c:Bridge,b:V,model:V,batch:bool)->Result<(&'static str,String)>{
    if !batch{return execute::run(run,c,b,model).await}
    let output=flow::run(&c,&b).await?;
    let mut v=run.view.lock().map_err(|_|IO)?;
    v["step"]=rows(&output["steps"]).len().into();
    v["log"]=output["steps"].clone();
    Ok(("done","기기 순서 작업이 완료되었습니다.".into()))
}

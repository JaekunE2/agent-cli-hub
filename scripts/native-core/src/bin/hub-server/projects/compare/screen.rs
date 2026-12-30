use super::*;
mod settings;
pub(super) use settings::read;
async fn call(h:&Hub,v:V)->Checked<V>{
    let (status,Json(value))=crate::dashboard::home::run(h.clone(),"/api/preview",Some(v),false).await;
    if !status.is_success(){return Err((status,Json(value)))}
    Ok(value)
}
pub(super) async fn verify(h:&Hub,run:&V,row:&mut V)->Checked<()>{
    let cfg=&run["screen"];
    if cfg.is_null(){return Ok(())}
    let mut raw=json!({"op":"open","candidate":row["id"],"entry":cfg["entry"],"keep":true});
    let chat=&run["chatScope"];
    if chat["sid"].is_string(){raw["sid"]=chat["sid"].clone()}
    else if chat["id"].is_string(){
        raw["term"]=chat["id"].clone();
        raw["startedAt"]=chat["startedAt"].clone();
    }else{
        raw["project"]=run["project"].clone();
        raw["task"]=run["task"].clone();
    }
    let open=call(h,raw).await?;
    let mut body=pick(&open,"id lease");
    let close=body.clone();
    body["op"]=json!("check");
    body["value"]=cfg["expected"].clone();
    body["replay"]=cfg["actions"].clone();
    let result=call(h,body).await;
    let mut end=close;
    end["op"]=json!("close");
    call(h,end).await?;
    let check=result?;
    let report=&check["report"];
    let devices=rows(&report["devices"]);
    if !report["id"].is_string()||devices.len()!=2||devices[0]["device"]!="desktop"||
        devices[1]["device"]!="mobile"{return Err(unavailable())}
    let passed=report["passed"]==true&&devices.iter().all(|d|d["passed"]==true);
    row["screen"]=json!({"id":report["id"],"passed":passed,"devices":devices});
    if s(&run["path"]).is_empty(){
        row["evidenceId"]=report["id"].clone();
        row["check"]=json!(if passed{"pass"}else{"fail"});
    }else if !passed{row["check"]=json!("fail")}
    Ok(())
}
pub(super) fn prompt(v:&V)->V{
    if !v.is_object(){return V::Null}
    let mut public=pick(v,"entry expected");
    public["actions"]=V::Array(rows(&v["actions"]).iter().map(|a|pick(a,"type selector")).collect());
    public
}

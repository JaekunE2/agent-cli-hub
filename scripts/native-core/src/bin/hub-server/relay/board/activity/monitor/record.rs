use super::*;
fn reason(v:&V)->String{
    match text(v){
        code@("APP_FAILED"|"RELAY_OFFLINE"|"TIMEOUT"|"ACCOUNT_UNAVAILABLE"|"TARGET_MISSING"|
            "CLI_FAILED"|"APP_INTERRUPTED"|"merge-blocked")=>code.to_owned(),
        _=>v.as_i64().map_or_else(||"실행 실패".into(),|n|format!("exit {n}")),
    }
}
fn short(s:&str)->String{digest(s.as_bytes())[..12].to_owned()}
pub(super) fn event(d:&mut V,e:Event)->Result<bool,Fail>{
    let Event{kind,target,occurrence,failed,agent,code,at}=e;
    if occurrence.is_empty()||target.is_empty(){return Ok(false)}
    let label=match kind{"app"=>"앱 실행","schedule"=>"스케줄","project"=>"프로젝트 작업","terminal"=>"CLI 시작",_=>return Ok(false)};
    let key=short(&format!("{kind}/{target}"));
    let mut index=rows(&d["issues"]).iter().position(|r|r["key"]==key&&
        r["recoveredAt"].as_u64().unwrap_or(0)==0&&r["resolved"]!=true);
    if !failed&&index.is_none(){return Ok(false)}
    let stamp=short(&format!("{key}/{occurrence}/{failed}"));
    let seen=d["seen"].as_array_mut().ok_or_else(io)?;
    if seen.iter().any(|s|s==&stamp){return Ok(false)}
    seen.insert(0,json!(stamp));
    seen.truncate(500);
    let opt=&d["options"];
    let since=opt["since"].as_u64().filter(|_|opt["share"]==true);
    let items=d["issues"].as_array_mut().ok_or_else(io)?;
    if index.is_none(){
        let id=crate::schedule_write::new_uuid().map_err(|_|io())?;
        let author=match agent.as_str(){"codex"|"claude"|"agy"=>&agent,_=>"human"};
        items.insert(0,json!({"id":id,"key":key,"kind":kind,"label":label,"agent":author,
            "reason":reason(&code),"count":0,"openedAt":at,"target":target.chars().take(180).collect::<String>()}));
        items.truncate(100);
        index=Some(0);
    }
    let item=&mut items[index.unwrap()];
    if failed{
        item["count"]=json!(item["count"].as_u64().unwrap_or(0).saturating_add(1));
    }else{item["recoveredAt"]=json!(at)}
    item["at"]=json!(at);
    if !failed||item["count"]==1{item["unread"]=json!(failed)}
    if since.is_some_and(|s|item["openedAt"].as_u64().is_some_and(|t|t>=s)){item["automatic"]=json!(true)}
    Ok(true)
}

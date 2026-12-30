use super::*;
fn requested(cfg:&V,b:&V,internal:bool)->bool{
    b["notify_dot"]!=false&&(cfg["handoffNotifyDot"]==true||internal&&b["notify_dot"]==true)
}
pub(super) fn prepare(row:&mut V,cfg:&V,b:&V,internal:bool){
    if !requested(cfg,b,internal){return}
    row["notifyDot"]=true.into();
    row["notifyLocal"]=internal.into();
    if let Ok(key)=dots::note_target(){row["dotTarget"]=key.into()}
    else{row["notifyError"]="Dots 계정 로그인을 확인하세요.".into()}
}
pub(super) fn queue(h:&Hub,r:&V){
    if h.port!=7777||r["notifyDot"]!=true||!r["dotTarget"].is_string(){return}
    let id=text(&r["id"]);
    let task=text(&r["task"]);
    let kind=match text(&r["status"]){"running"=>"시작","done"=>"완료","blocked"=>"확인 필요",_=>return};
    if !id.starts_with('H')||!task.starts_with('P')||![id,task].iter().all(|s|s[1..].bytes().all(|c|c.is_ascii_digit())){return}
    let note=json!({"internal":true,"relayKey":r["dotTarget"],
        "message":format!("[Pickle 인계 {id}] {kind} · Hub의 피클 {task}에서 확인하세요.")});
    let local=r["notifyLocal"]==true;
    let hub=h.clone();
    tokio::task::spawn_blocking(move||{
        if *hub.stop.borrow()||!mode().is_ok_and(|c|local||c["handoffNotifyDot"]==true){return}
        if dots::send_note(&hub,&note).is_err(){
            crate::events::publish(&hub.bus,"pickle",&json!({"type":"dot-notice-failed"}));
        }
    });
}
#[cfg(test)]#[test]
fn external_requests_cannot_opt_in_to_dots(){
    let cfg=json!({});
    let b=json!({"notify_dot":true});
    assert!(!requested(&cfg,&b,false));
    assert!(requested(&cfg,&b,true));
    let cfg=json!({"handoffNotifyDot":true});
    assert!(requested(&cfg,&b,false));
    assert!(!requested(&cfg,&json!({"notify_dot":false}),false));
}

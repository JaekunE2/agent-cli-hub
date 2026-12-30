use super::*;
fn last_saved()->Option<V>{
    let d=file("apps.json").ok()?.read().ok()??;
    let (a,_)=resolve(&d).ok()?;
    if !text(&a["env"]["DOTS_RELAY_ROOT"]).is_empty(){return None}
    let path=profiles::user().ok()?.join(".agent-cli-hub/apps/dots-relay/state.json");
    if !profiles::clean(&path){return None}
    let b=files::read(&path,2<<20).ok()??;
    let saved:V=serde_json::from_slice(&b).ok()?;
    if saved["version"]!=2{return None}
    let time=plain(&path)?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis();
    let threads=saved["threads"].as_object()?;
    Some(json!({"at":time,"paused":saved["paused"]==true,
        "stopped":threads.values().filter(|t|text(&t["state"]).starts_with("paused_")).count(),
        "uncertain":threads.values().filter(|t|t["state"]=="paused_delivery").count()}))
}
pub(in super::super) fn status()->Result<V>{
    let probe=cli::query("messages",&json!({"fresh":true,"limit":12}));
    let s=proxy("status",&V::Null).unwrap_or_default();
    let t=rows(&s["threads"]);
    let at=s["connection"]["at"].as_u64().unwrap_or(0);
    let issue=if s.is_null(){"앱 등록 및 포트 확인 필요"}
        else if s["offline"]==true{"꺼짐"}else if s["paused"]==true{"일시정지"}
        else if !text(&s["connection"]["error"]).is_empty()||s["connection"]["error"]==true{"최근 동기화 실패"}
        else if at==0{"동기화 대기"}else if now().saturating_sub(at)>90000{"동기화 지연"}else{"동기화 중"};
    let dots=match probe{Ok(v)=>format!("메시지 {}건 조회",rows(&v["messages"]).len()),Err(_)=>"조회 실패 · 기본 계정 로그인과 Dot 확인".into()};
    let mut v=json!({"ok":true,"dots":dots,"relay":issue,"pickle":pickle::diagnostic(),
        "paused":t.iter().filter(|v|v["paused"]==true).count(),
        "userPaused":t.iter().filter(|v|v["state"]=="paused_user").count(),
        "uncertain":t.iter().filter(|v|v["state"]=="paused_delivery").count()});
    if s["offline"]==true{v["lastSaved"]=json!(last_saved())}
    Ok(v)
}

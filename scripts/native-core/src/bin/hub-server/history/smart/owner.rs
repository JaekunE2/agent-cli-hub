use super::V;
#[cfg(test)]use serde_json::json;
fn ordinary(t:&V)->bool{
    t["exited"].is_null()&&t["startedAt"].as_u64().is_some_and(|n|n>0)&&
    ["operator","research","projectMerge","remoteRun","hibernation","restoring","appSession"].iter()
        .all(|k|t[*k]!=true)&&t["projectTask"].is_null()&&t["appId"].is_null()
}
pub(super) fn shadow(t:&V,rows:&[V],now:i64)->bool{
    if t["pid"]!=0||t["agent"]!="codex"||!ordinary(t)||
        !t["cwd"].as_str().is_some_and(|s|!s.is_empty())||
        !t["sessionId"].as_str().is_some_and(|s|!s.is_empty())||
        ["startedAt","lastOutputAt"].iter().any(|k|now.saturating_sub(t[*k].as_i64().unwrap_or(0))<15000){return false}
    let mut peers=rows.iter().filter(|p|p["id"]!=t["id"]&&p["exited"].is_null()&&
        p["pid"].as_u64().is_some_and(|n|n>0)&&p["agent"]=="codex"&&p["sessionId"]==t["sessionId"]);
    let Some(p)=peers.next()else{return false};
    ordinary(p)&&p["cwd"]==t["cwd"]&&p["account"]==t["account"]&&peers.next().is_none()
}
#[test]
fn only_clear_stale_shadow_is_excluded(){
    let t=json!({"id":"old","startedAt":1,"pid":0,"agent":"codex","sessionId":"sid","cwd":"same"});
    let mut p=t.clone();
    p["pid"]=1.into();p["id"]="live".into();
    let shadowed=|p:&V,n|shadow(&t,std::slice::from_ref(p),n);
    assert!(shadowed(&p,15100));
    assert!(!shadowed(&p,14999));
    assert!(!shadow(&t,&[p.clone(),p.clone()],15100));
    for k in ["account","cwd","restoring","remoteRun","agent","sessionId"]{
        let mut other=p.clone();other[k]=true.into();
        assert!(!shadowed(&other,15100),"{k}");
    }
}

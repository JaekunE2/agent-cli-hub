use super::*;
pub(super) fn finish(t:&mut V,b:&V,now:u64)->Result<()>{
    if !b["expectedStatus"].is_null()&&t["status"]!=b["expectedStatus"]{return Err(STALE)}
    if t["nativeGrant"].is_string()&&matches!(text(&t["phase"]),"launching"|"fetching"){return Err(STALE)}
    let waiting=t["status"]=="waiting";
    if !waiting&&t["status"]!="granted"{return Ok(())}
    t["status"]=if waiting{"cancelled"}else{"released"}.into();
    t["endedAt"]=now.into();
    let reason=text(&b["reason"]);
    t["endReason"]=if !reason.is_empty(){
        reason.chars().filter(|c|!c.is_control()).take(160).collect::<String>()
    }else if b["byUser"]==true{"대시보드에서 해제".into()}else if waiting{"취소됨".into()}else{"작업 종료".into()}.into();
    if let Some(code)=b["exitCode"].as_i64(){t["exitCode"]=code.into()}
    if t["transfer"].is_object(){
        t["cleanupStatus"]=if t["transfer"]["temporary"]==true{"unconfirmed"}else{"unmanaged"}.into();
        if !rows(&t["transfer"]["dirs"]).is_empty(){
            t["fetchStatus"]=if b["byUser"]==true{"skipped"}else if !text(&b["fetchError"]).is_empty(){"failed"}
                else if b["exitCode"]==0{"ok"}else{"skipped"}.into();
        }
    }
    Ok(())
}

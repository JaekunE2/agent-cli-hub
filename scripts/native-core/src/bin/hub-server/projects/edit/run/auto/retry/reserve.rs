use super::*;
pub(super) fn prepare(h:&Hub,b:&V,terms:&[V])->Output{
    let (f,mut data)=transaction::open().map_err(deny)?;
    let (i,j)=record::find(&data,b).map_err(deny)?;
    let p=&data["projects"][i];
    let t=&p["tasks"][j];
    if !pending(t)||!eligible(p,t)||!queue::ready(p).iter().any(|v|v==b){return Err(deny(STALE))}
    let mut active=t.clone();
    active["stage"]=json!("doing");
    active["reviewStatus"]=json!("rejected");
    scope::check(p,&active,b,terms)?;
    writer::check(&data,p,t,terms)?;
    let reason=crate::redaction::clean(text(&t["reviewNote"]).trim(),&h.auth.token);
    let count=t["retryCount"].as_u64().unwrap_or(0).checked_add(1).ok_or_else(||deny(STALE))?;
    let run=&t["lastRun"];
    let live=terms.iter().any(|u|u["exited"].is_null()&&u["projectTask"]["projectId"]==p["id"]&&
        u["projectTask"]["taskId"]==t["id"]&&u["projectTask"]["runId"]==run["runId"]&&
        u["startedAt"]==run["startedAt"]&&u["id"]==run["termId"]&&u["sessionId"]==t["lastSessionId"]);
    if !live||reason.is_empty()||reason.encode_utf16().count()>11800||!run["runId"].is_string(){
        return receipt::blocked(h,f,data,i,j)
    }
    let key=json!([p["id"],t["id"],run["runId"],count,reason]);
    let id=crate::schedule::storage::digest(key.to_string().as_bytes())[..32].to_owned();
    let body=json!({"projectId":p["id"],"taskId":t["id"],"mode":"after","requestId":id,
        "termId":run["termId"],"sessionId":t["lastSessionId"],
        "text":format!("검토 후 수정 요청 {count}회차\n{reason}\n기존 담당 범위에서 수정 후 관련 검사를 진행하세요.")});
    active["retryCount"]=json!(count);
    append(&mut active,"repair",true);
    active["lastRun"]["retryRequest"]=json!({"id":id,"endedAt":run["endedAt"]});
    active["lastRun"].as_object_mut().unwrap().remove("endedAt");
    data["projects"][i]["tasks"][j]=active;
    let _lock=sessions::WRITE.write().map_err(|_|deny(IO))?;
    record::save(h,f,data,i).map_err(deny)?;
    Ok(body)
}

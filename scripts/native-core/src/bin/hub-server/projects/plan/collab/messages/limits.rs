use super::*;
pub(super) fn stamp(b:&V,m:&V)->String{
    let data=json!([m["from"]["sessionId"],m["to"]["sessionId"],m["taskId"],m["targetTaskId"],m["purpose"],
        m["body"],m["subject"],m["contextRefs"],m["inReplyTo"],text(&b["threadId"])]);
    crate::schedule::storage::digest(data.to_string().as_bytes())
}
pub(super) fn old(c:&Room,key:&str,stamp:&str,msg:&V,b:&V)->Result<Option<V>>{
    let Some(r)=c.b["idempotency"].get(key)else{return Ok(None)};
    let old=rows(&c.b["messages"]).iter().find(|v|v["id"]==r["messageId"]).ok_or_else(busy)?;
    if r["digest"]!=stamp&&(r["native"]==true||self::stamp(b,old)!=stamp||
        !text(&b["threadId"]).is_empty()&&b["threadId"]!=old["threadId"]||old["to"]!=msg["to"]){
        return Err(error(StatusCode::CONFLICT,"IDEMPOTENCY_CONFLICT","같은 요청의 내용이 달라졌습니다."))
    }
    Ok(Some(json!({"message":old,"deduplicated":true})))
}
fn norm(s:&str)->String{s.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()}
pub(super) fn apply(c:&Room,b:&V,m:&mut V,manual:bool)->Result<()>{
    let thread=text(&b["threadId"]);
    m["threadId"]=json!(if thread.is_empty(){uid()?}else if valid(thread){thread.into()}else{return Err(invalid())});
    let prev=rows(&c.b["messages"]).iter().filter(|v|v["threadId"]==m["threadId"]).collect::<Vec<_>>();
    if prev.iter().any(|r|r["status"]=="stopped"){return Err(busy())}
    let total=prev.iter().filter(|r|r["kind"]=="question").count()+1;
    let max=prev.iter().rev().find_map(|v|v["maxRounds"].as_u64()).unwrap_or(12)
        .min(b["maxRounds"].as_u64().unwrap_or(4).clamp(1,12));
    let budget=prev.first().and_then(|r|r["maxUsageChars"].as_u64()).unwrap_or(24_000)
        .min(b["maxUsageChars"].as_u64().unwrap_or(24_000).max(200));
    let used=threads::usage(&prev)+threads::usage(&[m]);
    let repeats=prev.iter().rev().take(4).filter(|v|norm(text(&v["body"]))==norm(text(&m["body"]))).count();
    let hold=if total>max as usize{"max_rounds"}else if used>budget as usize{"usage_limit"}
        else if repeats>=2{"repetition_detected"}else{""};
    m["maxRounds"]=json!(max);
    m["round"]=json!(total);
    m["maxUsageChars"]=json!(budget);
    m["usage"]=json!({"rounds":total,"chars":used});
    m["expiresAt"]=json!(c.at+b["waitTimeoutMs"].as_u64().unwrap_or(1_800_000).clamp(1000,604_800_000));
    super::delivery(m,manual,hold)

}

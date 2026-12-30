use super::*;
#[cfg(test)] mod tests;

fn secret(v:&V)->bool {v["secret"]==true || v["isSecret"]==true}

pub fn display(doc:&V)->Option<V>{
    let q=rows(&doc["pendingQuestions"]).first()?;
    let mut out=json!({"id":q["id"],"persisted":true,"buttons":[]});
    if secret(q) {out["title"]=json!("비공개 입력은 원래 CLI에서 확인하세요.")}
    else {out["title"]=q["title"].clone();out["suggestions"]=json!(rows(&q["suggestions"]))}
    Some(out)
}

pub fn answered(doc:&V,b:&V)->bool {
    b["action"]=="answer" && text(&b["promptId"]).starts_with("codex-question:") &&
        rows(&doc["messages"]).iter().any(|m|m["origin"]==b["promptId"])
}

pub fn apply(doc:&mut V,b:&V,busy:bool)->Result<bool>{
    let id=text(&b["promptId"]);
    if busy || doc["agent"]!="codex" || !id.starts_with("codex-question:") {return Err(CONFLICT)}
    let q=&doc["pendingQuestions"][0];
    if q["id"]!=id {return Err(CONFLICT)}
    if b["action"]=="dismiss-questions" {
        doc["pendingQuestions"]=json!([]);
        doc["updatedAt"]=json!(now());
        return Ok(false)
    }
    if secret(q) || !doc["pendingProjectReply"].is_null() {return Err(cli::DENIED)}
    let s=text(&b["value"]).trim();
    if s.is_empty() || s.encode_utf16().count()>10000 {return Err(bad("질문 또는 답변을 확인하세요."))}
    let title=text(&q["title"]);
    let item=json!({"id":uuid()?,"text":format!("질문: {title}\n답변: {s}"),"origin":id});
    doc["pendingQuestions"].as_array_mut().ok_or(CONFLICT)?.remove(0);
    delivery::start(doc,item)?;
    Ok(true)
}

pub fn append(doc:&mut V,item:&V,token:&str){
    let id=text(&item["id"]);
    if id.is_empty() || !text(&doc["id"]).starts_with("chat-") || doc["agent"]!="codex"{return}
    let key=id.chars().take(180).collect::<String>();
    for (n,q) in rows(&item["questions"]).iter().take(10).enumerate(){
        let title=text(&q["title"]).trim();
        if secret(q)||title.is_empty()||rows(&doc["pendingQuestions"]).len()>=10{continue}
        let id=format!("codex-question:{key}:{n}");
        if rows(&doc["pendingQuestions"]).iter().any(|v|v["id"]==id) ||
            rows(&doc["messages"]).iter().any(|v|v["origin"]==id){continue}
        let short=|s:&str,n|crate::redaction::clean(s,token).chars().take(n).collect::<String>();
        let options=rows(&q["options"]).iter().filter_map(V::as_str).take(12)
            .map(|s|json!({"label":short(s,300),"value":short(s,1000)})).collect::<Vec<_>>();
        if doc["pendingQuestions"].is_null(){doc["pendingQuestions"]=json!([])}
        if let Some(list)=doc["pendingQuestions"].as_array_mut(){
            list.push(json!({"id":id,"title":short(title,2000),"buttons":[],"suggestions":options,"persisted":true}));
        }
    }
}

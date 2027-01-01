use super::*;
const DENIED:StatusCode=StatusCode::FORBIDDEN;

pub(crate) async fn post(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,Json(b):Json<V>)->Reply{
    if !headers.contains_key("host") || !sessions::local(&headers) || headers.contains_key("x-hub-relay-role"){
        return error(DENIED)
    }
    let result=match uri.path(){
        "/api/delegation/approve"=>approval::resolve(&b),
        "/api/delegation/after"=>start(h,b).await,
        "/api/delegation/pipeline/cancel"=>records::set(&h,text(&b["id"]),json!({"status":"cancelled"}))
            .map(|_|json!({"ok":true})),
        _=>Err(BAD),
    };
    match result{Ok(v)=>(StatusCode::OK,Json(v)),Err(code)=>error(code)}
}

async fn start(h:Hub,b:V)->Result<V>{
    if b.get("caller").is_some_and(|c|c!="user") || b.get("depth").is_some_and(|v|v!=0){return Err(DENIED)}
    let question=text(&b["question"]).trim();
    if question.is_empty() || question.encode_utf16().count()>2000{return Err(BAD)}
    let id=format!("pipe-{}",crate::schedule_write::new_uuid().map_err(|_|IO)?);
    let term=binding::term_id(&b["termId"]);
    let sid=text(&b["sessionId"]);
    if term.is_empty() && sid.is_empty() && b["apiOnly"]!=true{return Err(BAD)}
    let guard=crate::lifecycle::reserve_sidechat(&b).ok_or(CONFLICT)?;
    let targets=targets::select(&b).await?;
    let t=now();
    let agent=targets.iter().map(|v|v.label.as_str()).collect::<Vec<_>>().join(",");
    let children=targets.iter().enumerate().map(|(i,t)|json!({"id":format!("dc-{id}-{i}"),
        "parentId":id,"agent":t.label,"status":"waiting-turn"})).collect::<Vec<_>>();
    let row=json!({"id":id,"kind":"after","agent":agent,"termId":term,"children":children,
        "sessionId":sid,"expectedStartedAt":b["expectedStartedAt"],"question":crate::redaction::clean(question,&h.auth.token),
        "status":"waiting-turn","createdAt":t,"updatedAt":t,"ms":0,"reply":"","error":""});
    binding::busy(&h,&row).await?;
    let stop=records::insert(&h,row.clone())?;
    let response=json!({"ok":true,"pipeline":row});
    tokio::spawn(async move{
        let _guard=guard;
        if review::run(&h,&row,targets,stop).await.is_err(){
            let _=records::set(&h,&id,json!({"status":"error","error":"세션 또는 검토 대상 상태를 확인하세요."}));
        }
    });
    Ok(response)
}

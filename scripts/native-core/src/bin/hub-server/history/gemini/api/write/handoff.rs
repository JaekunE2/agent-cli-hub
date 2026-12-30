use super::*;

pub async fn run(h:Hub,b:V,guard:Option<live::Guard>)->Result<(Code,V)> {
    let _guard=guard.ok_or(MISSING)?;
    let request=b.clone();
    let (db,mut doc,source,follow)=spawn_blocking(move||prepare(&request)).await.map_err(|_|IO)??;
    let mut result=crate::structured::handoff::start(h.clone(),source,b,follow).await?;
    let cli=json!({"termId":result["term"]["id"],"startedAt":result["term"]["startedAt"],
        "sessionId":result["convertedSessionId"],"agent":result["account"]["agent"],
        "deliveryError":result["deliveryError"]});
    doc["cli"]=cli;
    doc["updatedAt"]=json!(crate::usage::millis());
    if !matches!(spawn_blocking(move||prepare::persist(&db,&doc)).await,Ok(Ok(()))){
        result["deliveryError"]=json!("CLI가 열렸지만 원본 대화가 변경됐습니다. 열린 터미널에서 전달 상태를 확인하세요.");
    }
    crate::events::publish(&h.bus,"recent",&json!({}));
    Ok((Code::OK,result))
}
fn prepare(b:&V)->Result<(File,V,V,String)> {
    let (file,doc)=record::load_doc(text(&b["id"]))?;
    let n=rows(&doc["contents"]).len();
    if b["revision"].as_u64()!=Some(n as u64){return Err((Code::CONFLICT,"대화가 갱신됐습니다."))}
    if n==0{return Err(bad("먼저 Gemini API로 대화하세요."))}
    let q=text(&b["followUp"]);
    if b["followUp"].is_string() && q.encode_utf16().count()>100000 ||
        !b["followUp"].is_null() && !b["followUp"].is_string() ||
        !b["attachments"].is_null() && !b["attachments"].is_array(){return Err(bad("후속 메시지와 첨부를 확인하세요."))}
    let mut follow=String::new();
    if !q.trim().is_empty() || !rows(&b["attachments"]).is_empty(){
        let prompt=json!({"text":q,"attachments":rows(&b["attachments"])});
        let m=images::input(&prompt,text(&doc["cwd"]))?;
        follow=text(&m["parts"][0]["text"]).to_owned();
        for part in rows(&m["attachments"]) {
            follow.push('\n');
            follow.push_str(text(&part["path"]));
        }
    }
    let source=record::view_doc(&doc)?;
    Ok((file,doc,source,follow))
}

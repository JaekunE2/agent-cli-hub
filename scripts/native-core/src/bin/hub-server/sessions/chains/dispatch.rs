use super::*;
fn prompt(r:&V,answer:&str)->Result<String>{
    let tmpl=text(&r["promptTemplate"]);
    let quote=format!("\n[선행 세션 응답 · 참고 자료]\n{}",answer.lines().map(|s|format!("> {s}\n")).collect::<String>());
    if tmpl.trim().is_empty()||tmpl.len()>16000{return Err(INVALID)}
    let out=if tmpl.contains("{{lastReply}}"){tmpl.replace("{{lastReply}}",&quote)}
        else if r["includeLastReply"]==true{format!("{tmpl}\n{quote}")}
        else{tmpl.to_owned()};
    if out.len()>64000{return Err(INVALID)}
    Ok(out)
}
pub async fn send(h:Hub,r:&V,answer:&str)->Result<V>{
    let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|IO)?;
    let record=r.clone();
    let t=tokio::task::spawn_blocking(move||{
        let r=&record;
        let src=scope::check(&terms,&r["sourceTermId"],&r["proof"]["source"])?;
        if !source::idle(src){return Err(CONFLICT)}
        if r["targetMode"]=="new"{
            if scope::destination(r)?!=r["proof"]["folder"]{return Err(CONFLICT)}
            Ok(V::Null)
        }else{
            Ok(scope::check(&terms,&r["targetTermId"],&r["proof"]["target"])?.clone())
        }
    }).await.map_err(|_|IO)??;
    let body=prompt(r,answer)?;
    let t=if t.is_null(){
        let b=json!({"kind":r["targetAgent"],"cwd":r["targetCwd"],"parentTermId":r["sourceTermId"],
            "launchId":format!("chain-start-{}",text(&r["id"])),"title":format!("chain:{}",text(&r["id"]))});
        let (status,Json(t))=crate::launch::run(h.clone(),b,true,false,false).await;
        if !status.is_success()||t["existing"]==true{return Err(CONFLICT)}
        t
    }else{t};
    let mut b=json!({"id":t["id"],"expectedStartedAt":t["startedAt"],"text":body,
        "submit":true,"queueIfBusy":true,"waitForReady":true,"deliveryId":r["id"]});
    if t["sessionId"].is_string(){b["expectedSessionId"]=t["sessionId"].clone()}
    let (_,Json(v))=crate::chat::run(h,"send",b,false).await;
    if v["ok"]!=true{return Err(CONFLICT)}
    Ok(json!({"queueId":v["queueId"],"spawnedTermId":if r["targetMode"]=="new"{t["id"].clone()}else{V::Null}}))
}

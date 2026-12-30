use super::*;
const STAGES:[(&str,&str);4]=[("done","연결된 카드가 완료되었습니다."),("blocked","작업 중 확인이 필요합니다. 추가 의견을 답글로 남겨 주세요."),
    ("doing","작업을 시작했습니다."),("registered","검토 대기 카드에 등록했습니다.")];
pub(super) fn confirmed(r:&mut V,stage:&str){
    if !r["reported"].is_array(){r["reported"]=json!([])}
    if !rows(&r["reported"]).iter().any(|s|s==stage){
        r["reported"].as_array_mut().unwrap().push(json!(stage));
    }
    for k in ["pendingReply","retryStage","attempts","missing"]{r.as_object_mut().unwrap().remove(k);}
}
pub(super) async fn dispatch(c:&V,f:File,mut d:V)->Reply{
    for i in 0..rows(&d["inbox"]).len(){
        let r=&mut d["inbox"][i];
        if !r["card"].is_object()||r["type"]!="request"||r["resolved"]==true||!r["pendingReply"].is_null()||!id(&r["id"]){continue}
        let pid=text(&r["card"]["projectId"]).to_owned();
        let Some(p)=tokio::task::spawn_blocking(move||crate::projects::existing(&pid)).await.ok().flatten()else{continue};
        let Some(t)=rows(&p["tasks"]).iter().find(|t|t["id"]==r["card"]["taskId"])else{continue};
        let (stage,label)=STAGES[if t["stage"]=="done"{0}else if t["reviewPaused"]==true{1}else if t["stage"]=="doing"{2}else{3}];
        if rows(&r["reported"]).iter().any(|v|v==stage){continue}
        let agent=match text(&t["lastRun"]["agent"]){v@("codex"|"claude"|"agy")=>v,_=>"human"};
        let key=text(&r["id"]).to_owned();
        let body=format!("[Hub 후속 작업] {label} · {:.12}/{stage}",key);
        let request=publish::prepare(c,Some(&r["postId"]),json!({"agent":agent,"body":body}))?;
        r["pendingReply"]=json!(stage);
        r["attempts"]=if r["retryStage"]==stage{json!(r["attempts"].as_u64().unwrap_or(0).saturating_add(1))}else{json!(1)};
        r["retryStage"]=json!(stage);
        r["missing"]=json!(0);
        let _=state::save(f,d).await?;
        let (f,mut saved)=state::load(c).await?;
        let r=saved["inbox"].get_mut(i).ok_or_else(io)?;
        if r["id"]!=key||r["pendingReply"]!=stage{return Err(io())}
        publish::send(request).await?;
        confirmed(r,stage);
        return state::save(f,saved).await
    }
    state::save(f,d).await
}

use super::*;
pub(super) fn draft(r:&V)->V{
    let (label,why)=(text(&r["label"]),text(&r["reason"]));
    json!({"channel":"env-issues","agent":r["agent"],"tags":["hub-issue",r["kind"]],
        "title":format!("{label} 오류 · {why} [{}]",text(&r["key"])),
        "body":format!("{label} 중 {why} ({}회).\n같은 증상이 있으면 재현 여부와 해결 방법을 답글로 알려 주세요.\n참조 {}",r["count"],text(&r["id"]))})
}
pub(super) async fn share(c:&V,f:File,mut d:V,key:&V)->Reply{
    let Some(i)=rows(&d["issues"]).iter().position(|r|id(key)&&r["id"]==*key)else{
        return Err(bad("오류 기록이 없습니다."))
    };
    let r=&d["issues"][i];
    if !matches!(text(&r["kind"]),"app"|"schedule"|"project"|"terminal")||!r["postId"].is_null()&&!id(&r["postId"]){return Err(bad("오류 기록을 확인하세요."))}
    if r["uncertain"]==true{return Err(bad("게시 여부를 먼저 CHBook에서 확인하세요."))}
    let reply=id(&r["postId"]);
    if r["resolved"]==true||reply!=r["recoveredAt"].as_u64().is_some()||reply&&r["replied"]==true{
        return Ok(Json(state::view(d)))
    }
    let data=if reply{
        json!({"agent":r["agent"],"body":format!("같은 작업의 이후 실행이 정상 종료되었습니다. 다른 환경의 해결 여부는 별도 확인이 필요합니다. 참조 {}",text(key))})
    }else{draft(r)};
    let request=publish::prepare(c,reply.then_some(&r["postId"]),data)?;
    d["issues"][i]["pending"]=json!(true);
    let _=state::save(f,d).await?;
    let (file,mut saved)=state::load(c).await?;
    if saved["issues"][i]["id"]!=*key||saved["issues"][i]["uncertain"]!=true{return Err(io())}
    let result=publish::send(request).await?;
    let r=&mut saved["issues"][i];
    r["uncertain"]=json!(false);
    if reply{r["replied"]=json!(true)}else{r["postId"]=result}
    state::save(file,saved).await
}

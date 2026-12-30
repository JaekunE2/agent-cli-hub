use super::*;
pub(super) async fn confirm(c:&Client,b:&mut V)->Result<()>{
    let term=text(&b["termId"]);
    let err="AI 협업은 호출한 세션에서만 시작할 수 있습니다.";
    if term.is_empty()||!c.term.is_empty()&&term!=c.term||b["depth"]!=0{return Err(err.into())}
    let live=c.get("/api/overview").await?;
    let mut candidates=list(&live["terms"]).iter().filter(|t|t["exited"].is_null()&&t["id"]==term);
    let t=candidates.next().filter(|t|t["startedAt"].is_u64()&&t["hibernation"]!=true).ok_or(err)?;
    let sid=text(&t["sessionId"]);
    if candidates.next().is_some()||!text(&b["sessionId"]).is_empty()&&b["sessionId"]!=sid{return Err(err.into())}
    b["sessionId"]=json!(sid);
    b["expectedStartedAt"]=t["startedAt"].clone();
    b["allowReadTools"]=false.into();
    Ok(())
}

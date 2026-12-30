use super::*;
pub(super) fn requested(b:&V)->bool{
    b["kind"]=="codex"&&(b["recoverMissingSource"]==true||!text(&b["recoverFollowUp"]).is_empty())
}
pub(super) async fn prove(h:&Hub,b:&mut V)->Result<bool,Reply>{
    if b["isolateWorktree"]==true||prepare::parent(b).is_some()||b["windowParent"].is_object()||b["fork"]==true{
        return Err(invalid())
    }
    if let Some(failed)=b.get("failedTermId"){
        let id=failed.as_u64().map_or_else(||text(failed).to_owned(),|n|n.to_string());
        let account=prepare::account(b);
        let account=if account.is_empty(){"default"}else{account};
        let proof=host::ask(h,json!({"op":"missing-source","id":id,"account":account})).await?;
        if proof["id"]!=id||!crate::schedule::input::uuid(text(&proof["sessionId"]))||
            !text(&b["resume"]).is_empty()&&b["resume"]!=proof["sessionId"]{return Err(changed())}
        b["resume"]=proof["sessionId"].clone();
        return Ok(true)
    }
    let id=text(&b["resume"]).to_owned();
    if !crate::schedule::input::uuid(&id){return Err(invalid())}
    match spawn_blocking(move||prepare::lineage::available(&id)).await.ok().flatten(){
        Some(false)=>Ok(true),
        Some(true) if b["recoverMissingSource"]==true&&text(&b["recoverFollowUp"]).is_empty()=>Ok(false),
        None=>Err(error("MISSING_SOURCE","원본 대화를 확인할 수 없어 새 세션을 만들지 않았습니다. 원래 CLI 계정과 대화 기록을 확인하세요.")),
        _=>Err(error("RECOVERY_UNCONFIRMED","원본 누락을 확인하지 못해 대화를 새로 만들지 않았습니다."))
    }
}

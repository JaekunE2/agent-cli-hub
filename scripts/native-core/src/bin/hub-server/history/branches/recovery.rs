use super::*;

// Only the launch handler may request a recovery handoff after proving a missing rollout.
pub(crate) async fn open(h:&Hub,b:V,stamp:Option<String>,remote:bool)->Result<V>{
    let id=text(&b["resume"]);
    let hold=sessions::erase::claim(id).ok_or_else(stale)?;
    let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|stale())?;
    if terms.iter().any(|t|t["sessionId"]==id&&(t["exited"].is_null()||t["hibernation"]==true)){
        return Err(fail("같은 대화가 이미 열려 있습니다. 세션 목록에서 기존 대화를 확인하세요."))
    }
    let port=h.port;
    let plan=spawn_blocking(move||{
        let mut fields=b;
        fields["id"]=fields["resume"].clone();
        fields["prompt"]=fields["recoverFollowUp"].take();
        fields["targetAgent"]="codex".into();
        let mut q=Input::parse(false,fields,remote)?;
        q.mode="recover".into();
        let src=Snapshot::get(&q)?;
        if src.src.agent!="codex"||src.cwd.is_empty()||src.context.is_empty(){return Err(stale())}
        let cwd=src.cwd.clone();
        let mut plan=plan::prepare(q,src,cwd,port)?;
        if !crate::history::bind::same_profile(text(&plan.branch["parentSessionId"]),plan.body["env"]["CODEX_HOME"].as_str()){
            return Err(fail("원본을 만든 Codex 계정을 선택하세요."))
        }
        if let Some(key)=stamp{plan.body["meta"]["launchStamp"]=key.into()}
        Ok(plan)
    }).await.map_err(|_|stale())??;
    let mut out=dispatch::start(h,plan,None,remote).await?;
    drop(hold);
    if out.get("deliveryError").is_some(){
        return Err((StatusCode::CONFLICT,Json(json!({"ok":false,"term":out["term"],"delivery":"unconfirmed",
            "error":"복구 세션은 열렸지만 요청 전송 여부를 확인하지 못했습니다. 복구 터미널을 확인하세요."}))))
    }
    let mut term=out["term"].take();
    term["recovered"]=true.into();
    Ok(term)
}

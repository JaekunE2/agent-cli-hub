use super::*;
mod select;
mod resume;
mod transfer;
mod inline;

fn current(t:&V)->&str{
    t["accountId"].as_str().or_else(||t["account"]["id"].as_str()).filter(|id|!id.is_empty()).unwrap_or("default")
}

fn stale()->Reply{skip("세션 또는 계정이 변경되었습니다. 목록을 다시 확인하세요.")}
pub(super) async fn local(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return denied()}
    run(h,b,false).await
}
pub(crate) async fn run(h:Hub,b:V,remote:bool)->Reply{
    if !h.host.lifecycle||!h.host.launch{return offline()}
    let Some(lease)=crate::activity::begin(&h,"계정 전환")else{return stale()};
    let (status,Json(mut v))=match tokio::spawn(async move{let _lease=lease;change(h,b,remote).await}).await{
        Ok(Ok(v))=>done(v),
        Ok(Err(e))=>e,Err(_)=>offline()
    };
    if remote{
        crate::relay::redact(&mut v);
        if let Some(term)=v.get_mut("term"){crate::relay::redact(term)}
    }
    (status,Json(v))
}
async fn change(h:Hub,b:V,remote:bool)->Result<V>{
    let sid=text(&b["sessionId"]);
    if !crate::schedule::input::uuid(sid)||b["force"]==true||b["interrupt"]==true||
        b["openMode"].as_str().is_some_and(|k|k!="dashboard")||
        ["admin","skipPermissions","cwd","env","cmd"].iter().any(|k|b.get(*k).is_some()){
        return Err(skip("대화와 대시보드 터미널을 확인하세요. 작업 중단과 강제 종료는 지원하지 않습니다."))
    }
    let (t,account,spec)=select::target(&h,&b,remote).await?;
    let _scope=lease::retire(&t)?;
    let prompt=transfer::request(&b)?;
    if t["agent"]!=spec["kind"]{
        return transfer::handoff(&h,&b,spec,account,prompt,remote).await
    }
    if b["workHandoff"]==true{return Err(stale())}
    let (term,reused)=if b["keepAccount"]==true&&t["agent"]=="codex"&&t["exited"].is_null(){
        if !prompt.is_empty(){return Err(stale())}
        inline::apply(&h,&t,&spec).await?
    }else{
        let explicit=b["termId"].is_string()&&b["termId"]==t["id"]&&b["expectedSessionId"]==sid&&
            b["expectedStartedAt"].is_u64()&&b["expectedStartedAt"]==t["startedAt"]&&
            (b["keepAccount"]==true||b["account"].as_str().is_some_and(|id|!id.is_empty()&&id!="auto"));
        resume::apply(&h,&t,spec,explicit).await?
    };
    let mut answer=json!({"ok":true,"term":term,"account":account,"existing":reused});
    if !reused&&!prompt.is_empty(){transfer::send(&h,&mut answer,prompt).await}
    crate::events::publish(&h.bus,"overview",&json!({}));
    Ok(answer)
}

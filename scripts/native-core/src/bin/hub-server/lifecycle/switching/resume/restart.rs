use super::*;

pub(super) async fn swap(h:&Hub,t:&V,launch:V,live:bool,explicit:bool)->Result<V>{
    let id=text(&t["id"]);
    // Stage all validation and the original recovery pointer before retiring a live CLI.
    let prior=if live{
        host::call(h,id,"check",t,&V::Null,explicit).await?;
        recovery::store(t,true).await?;
        if let Err(e)=host::call(h,id,"hibernate",t,&V::Null,explicit).await{
            if e.0==Code::CONFLICT{recovery::store(t,false).await?}
            return Err(e)
        }
        let stopped=host::exited(h,id,t).await?;
        if stopped["hibernation"]!=true{return Err(stale())}
        stopped
    }else{t.clone()};
    if let Err(e)=wake::start(h,&prior,launch,true).await{
        // A late or lost response is never a reason to start a second process.
        if e.0==Code::SERVICE_UNAVAILABLE{return Err(e)}
        let state=host::inspect(h,id).await?;
        if state["hostStarted"]!=prior["hostStarted"]||state["sessionId"]!=prior["sessionId"]||state["hibernation"]!=true||state["exited"]!=0{
            return Err(e)
        }
        if live&&state["account"]==prior["account"]&&wake::run_claimed(h,&state).await.is_ok(){
            let term=host::inspect(h,id).await?;
            return Err((Code::CONFLICT,Json(json!({"ok":false,"term":public(&term),"restored":true,
                "error":"전환하지 못해 기존 계정으로 복구했습니다."}))))
        }
        return Err(skip("전환을 확인하지 못해 원래 대화를 절전 상태로 보존했습니다. 계정 정보를 확인한 뒤 다시 여세요."))
    }
    let term=host::inspect(h,id).await?;
    if term["sessionId"]!=t["sessionId"]||!term["exited"].is_null()||term["startedAt"]==t["startedAt"]{
        return Err(stale())
    }
    Ok(public(&term))
}

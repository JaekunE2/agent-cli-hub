use super::*;
mod close;
mod agy;
fn id(v:&V)->Option<String>{
    if v.is_u64(){return Some(v.to_string())}
    v.as_str().filter(|s|!s.is_empty()&&s.len()<=128&&s.bytes().all(|c|
        c.is_ascii_alphanumeric()||matches!(c,b'_'|b'-'))).map(str::to_owned)
}
pub(super) async fn run(h:Hub,key:&str,b:V,headers:Option<HeaderMap>)->Result<V>{
    let invalid=||skip("터미널 ID와 시작 시각을 확인하세요.");
    let id=id(&b["id"]).ok_or_else(invalid)?;
    let mut t=host::inspect(&h,&id).await?;
    let op=match key{
        "hibernate-check"=>"check",
        "discard-unused"=>"discard",
        "cleanup" if b["cleanup"]=="exited"=>"forget",
        "cleanup" if b["cleanup"]=="dormant"=>"dormant",
        "cleanup"=>return Err(invalid()),
        _=>key
    };
    if (matches!(key,"hibernate"|"hibernate-check"|"cleanup")||b.get("startedAt").is_some())&&b["startedAt"]!=t["startedAt"]||
        b.get("expectedStartedAt").is_some_and(|v|*v!=t["startedAt"])||
        b.get("expectedSessionId").is_some_and(|v|*v!=t["sessionId"]){return Err(invalid())}
    if t["retiring"]==true{return Err(skip("이미 종료를 처리 중입니다."))}
    if op=="forget"&&(t["exited"].is_null()||t["hibernation"]==true)||
        !matches!(op,"close"|"forget"|"wake")&&!t["exited"].is_null(){return Err(invalid())}
    if op=="close"{close::validate(&b,&t,headers.is_none())?}
    if op=="wake"{return wake::run(&h,&t).await}
    let _scope=lease::retire(&t)?;
    let claim=if let Some(sid)=t["sessionId"].as_str().filter(|s|!s.is_empty()){
        Some(sessions::erase::claim(sid).ok_or_else(||skip("같은 대화의 다른 요청을 처리 중입니다."))?)
    }else{None};
    let graceful=op=="close"&&b["gracefulAgy"]==true;
    let (row,action,port)=(t.clone(),if graceful{"agy-close"}else{op}.to_owned(),h.port);
    spawn_blocking(move||guard::check(&row,&action,port)).await.map_err(|_|offline())??;
    if t["exited"].is_null(){
        if graceful{
            if headers.is_none(){return Err(denied())}
            agy::exit(&h,&id,&t,&b).await?;
        }else{host::call(&h,&id,op,&t,&V::Null,false).await?;}
        if op=="check"{return Ok(json!({"ok":true,"eligible":true,"pendingExit":false}))}
        t=host::wait_exit(&h,&id,&t,graceful).await?;
    }
    if op=="hibernate"{
        if t["hibernation"]!=true{return Err(skip("절전 상태를 확인할 수 없습니다."))}
        recovery::store(&t,true).await?
    }else{
        let sleep=t["hibernation"]==true;
        if sleep||crate::schedule::input::uuid(text(&t["sessionId"])){
            recovery::store(&t,false).await?
        }
        if let Err(e)=host::call(&h,&id,"forget",&t,&V::Null,op=="close").await{
            if sleep{recovery::store(&t,true).await?}
            return Err(e)
        }
    }
    drop(claim);
    close::finish(h,t,op,b,headers).await
}

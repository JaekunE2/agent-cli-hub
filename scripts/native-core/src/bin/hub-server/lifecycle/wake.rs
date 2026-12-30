use super::*;
mod receipt;
fn spec(t:&V,port:u16)->Result<V>{
    guard::check(t,"wake",port)?;
    let mut b=json!({"kind":t["agent"],"resume":t["sessionId"]});
    crate::term::keep_fast(t,&mut b);
    for k in ["title","model","effort"]{
        if t[k].is_string(){b[k]=t[k].clone()}
    }
    if t["account"]["id"].is_string(){b["account"]=t["account"]["id"].clone()}
    prepare(t,&b,port)
}
pub(super) fn prepare(t:&V,b:&V,port:u16)->Result<V>{
    let mut launch=if t["agent"]=="agy"{
        crate::launch::wake_agy(b,text(&t["cwd"]),port)?
    }else{crate::launch::project(b.clone(),false,port)?};
    launch["id"]=t["id"].clone();
    for k in ["ACH_TERM_ID","ACH_HUB_PARENT_TERM"]{launch["env"][k]=t["id"].clone()}
    Ok(launch)
}
pub(super) async fn run(h:&Hub,t:&V)->Result<V>{
    let sid=text(&t["sessionId"]);
    if t["hibernation"]!=true||t["exited"]!=0||!crate::schedule::input::uuid(sid){
        return Err(skip("재개할 절전 세션을 확인하세요."))
    }
    let _guard=sessions::erase::claim(sid).ok_or_else(||skip("같은 대화가 이미 처리 중입니다."))?;
    run_claimed(h,t).await
}
pub(super) async fn run_claimed(h:&Hub,t:&V)->Result<V>{
    let (prior,port)=(t.clone(),h.port);
    let launch=spawn_blocking(move||spec(&prior,port)).await.map_err(|_|offline())??;
    start(h,t,launch,false).await
}
pub(super) async fn start(h:&Hub,t:&V,launch:V,switch:bool)->Result<V>{
    let id=text(&t["id"]);
    let sid=text(&t["sessionId"]);
    let started=receipt::send(h,t,launch,switch).await?;
    let expected=json!({"sessionId":sid,"generation":started["generation"],"wakeId":started["wakeId"]});
    let until=tokio::time::Instant::now()+tokio::time::Duration::from_secs(10);
    loop{
        match host::call(h,id,"wake-status",&expected,&V::Null,false).await{
            Ok(v) if v["ready"]==true=>break,
            Ok(_)=>{},
            Err(e) if e.0==Code::SERVICE_UNAVAILABLE&&expected["wakeId"].is_string()=>{},
            Err(e)=>return Err(e)
        }
        if tokio::time::Instant::now()>=until{return Err(skip("재개한 CLI의 입력 상태를 확인해 주세요."))}
        tokio::time::sleep(tokio::time::Duration::from_millis(200)).await;
    }
    recovery::store(t,false).await?;
    crate::events::publish(&h.bus,"overview",&json!({}));
    Ok(json!({"ok":true,"id":id,"startedAt":started["startedAt"]}))
}

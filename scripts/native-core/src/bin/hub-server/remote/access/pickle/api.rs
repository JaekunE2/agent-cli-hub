use super::*;
mod panel;
mod funnel;
pub(super) async fn local(State(h):State<Hub>,m:Method,OriginalUri(uri):OriginalUri,x:HeaderMap,b:Bytes)->Response{
    let op=uri.path().strip_prefix(BASE).unwrap_or("").trim_start_matches('/').to_owned();
    let chat=if m==Method::GET{op.is_empty()||op=="files"||op.starts_with("show/")||op.starts_with("f/")}
        else{matches!(op.as_str(),"add"|"say"|"status")};
    if !(super::local(&h,&x)||chat&&super::local_chat(&h,&x)){return respond(Err(NO))}
    if op=="android"||op.starts_with("android/"){return android::local(&h,&uri,m,&x,b).await}
    if m==Method::GET&&op.starts_with("f/"){
        return match tokio::task::spawn_blocking(move||files::send(&op[2..],header(&x,"range"))).await.unwrap_or(Err(IO)){
            Ok(r)=>r,Err(e)=>respond(Err(e))
        }
    }
    if b.len()>262144{return respond(Err(INVALID))}
    let body=if m==Method::POST{
        match serde_json::from_slice::<V>(&b){Ok(v) if v.is_object()=>v,_=>return respond(Err(INVALID))}
    }else{V::Null};
    if op=="funnel"{return respond(funnel::call(&h,&m,&body).await)}
    if op=="config"&&m==Method::POST{
        return respond(panel::configure(&h,&body).await)
    }
    respond(tokio::task::spawn_blocking(move||run(&h,&m,&op,&body)).await.unwrap_or(Err(IO)))
}
fn run(h:&Hub,m:&Method,op:&str,b:&V)->Result<V>{
    let cfg=settings::load()?;
    if op.starts_with("handoff"){return share::handoff::route(h,m,op,b,true)}
    if m==Method::GET{
        if op=="files"{return Ok(json!({"files":files::list(None,None)?,"stt":{"mode":files::speech_mode(&cfg)}}))}
        if op.is_empty(){return panel::info(&cfg,true)}
        if let Some(id)=op.strip_prefix("show/"){
            let db=tasks::get()?;
            let t=tasks::find(&db,id)?;
            return Ok(json!({"item":t,"files":files::list(None,Some(t))?}))
        }
        return Err(ABSENT)
    }
    match op{
        "add"|"say"|"status"|"watch"|"reset-poll"=>return Ok(json!({"ok":true,"item":tasks::change(h,op,b)?})),
        "attach"=>return files::attach(h,b),
        s if s.starts_with("sessions/")=>return share::admin(h,op,b),
        "assistant"=>return assistant::manage(&cfg,b),
        "rotate"=>{auth::rotate()?;}
        "login"=>auth::configure(b)?,
        _=>return Err(ABSENT),
    }
    panel::info(&cfg,false)
}

use super::*;
pub(super) async fn action(c:&Bridge,op:&str,b:&V)->Result<V>{
    if b["force"]==true{return Err(DENY)}
    if let Some(i)=b["i"].as_str(){
        let i=i.parse::<u32>().map_err(|_|INVALID)?;
        if op=="tap"{return c.apply("tap",&json!({"i":i}),None).await}
    }
    match op{
        "tap"|"longpress"|"key"|"swipe"|"text"=>c.apply(op,b,None).await,
        "launch"=>c.launch(text(&b["pkg"])).await,
        _=>Err(DENY)
    }
}
pub(super) async fn push(h:&Hub,op:&str,q:&Params,raw:Bytes)->Result<Response>{
    let id=if op=="api/push"{""}else{op.strip_suffix("/api/push").ok_or(INVALID)?};
    if let Ok(s)=std::str::from_utf8(&raw){
        if crate::redaction::clean(s,&h.auth.token)!=s||guard::secret_text(s){return Err(DENY)}
    }
    let d=config::get(id,false)?;
    let _lease=lock::acquire(&d)?;
    let c=Bridge::open(d,false)?;
    Ok(respond(c.push(q,raw).await))
}

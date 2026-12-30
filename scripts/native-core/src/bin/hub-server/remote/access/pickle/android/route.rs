use super::*;
pub(in crate::remote::access::pickle) async fn route(h:&Hub,m:&Method,p:&str,q:&Params,b:&V,root:Option<&str>)->Result<Response>{
    let remote=root.is_some();
    let (id,api)=if p=="api"||p.starts_with("api/"){("",p)}else{p.split_once('/').unwrap_or((p,""))};
    if *m==Method::GET&&api.is_empty(){
        if let Some(base)=root{return read::picker(base,id)}
    }
    let op=api.strip_prefix("api/").ok_or(ABSENT)?;
    if op.is_empty()||op.split('/').any(|s|s.is_empty()||matches!(s,"."|"..")){return Err(INVALID)}
    let dev=config::get(id,remote)?;
    let bridge=Bridge::open(dev,remote)?;
    if let Some(name)=op.strip_prefix("agent/"){return agent::handle(h,bridge,m,name,q,b).await}
    if matches!(op,"batch"|"jobs"|"routines")||op.starts_with("jobs/")||op.starts_with("routines/"){
        return flow::handle(h,bridge,m,op,q,b).await
    }
    if *m==Method::GET{return read::show(&bridge,op,q).await}
    if *m!=Method::POST||!b.is_object(){return Err(INVALID)}
    if *h.stop.borrow(){return Err(IO)}
    let _lease=lock::acquire(&bridge.d)?;
    writes::action(&bridge,op,b).await.map(|v|respond(Ok(v)))
}

use super::*;
use axum::http::HeaderMap;
pub async fn get(State(h):State<Hub>,headers:HeaderMap)->Reply{
    if !local(&headers){return routes::error(DENIED)}
    run(h,None,false).await
}
pub async fn post(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !local(&headers){return routes::error(DENIED)}
    run(h,Some(b),false).await
}
async fn terms(h:&Hub)->Result<Vec<V>>{Ok(h.host.display(&h.auth.token).await.map_err(|_|IO)?.0)}
async fn change(h:&Hub,b:V)->Result<V>{
    let before=terms(h).await?;
    let (b,rows)=tokio::task::spawn_blocking(move||select(&b,&before).map(|v|(b,v))).await.map_err(|_|IO)??;
    let current=terms(h).await?;
    let result=tokio::task::spawn_blocking(move||{
        let _guard=WRITE.write().map_err(|_|IO)?;
        let file=disk::File::open(FILE)?;
        let mut data=file.read()?.unwrap_or_else(||json!([]));
        let ids=data.as_array_mut().ok_or(IO)?;
        if !ids.iter().all(V::is_string){return Err(IO)}
        let n=ids.len();
        if b["action"]=="restore"{ids.retain(|id|id!=&b["id"])}
        else{
            let p=policy::read().ok_or(IO)?;
            let mut named=ids.iter().map(|v|text(v).to_owned()).collect::<HashSet<_>>();
            for src in rows{
                if p.hidden.contains(&src.id)||active(&current,&src.id)||
                    files::plain(&src.path).and_then(|m|m.modified().ok())!=Some(src.mtime){
                    if b["action"]=="bulk"{continue}
                    return Err(CONFLICT)
                }
                if named.insert(src.id.clone()){ids.push(json!(src.id))}
            }
        }
        let count=n.abs_diff(ids.len());
        if count>0{file.save(&data)?;policy::invalidate(FILE);}
        Ok(json!({"ok":true,"count":count}))
    }).await.map_err(|_|IO)??;
    if result["count"]!=0{crate::events::publish(&h.bus,"recent",&json!({}));}
    Ok(result)
}
pub async fn run(h:Hub,b:Option<V>,remote:bool)->Reply{
    let response=if let Some(b)=b{change(&h,b).await}else{
        let Ok(rows)=terms(&h).await else{return routes::error(IO)};
        tokio::task::spawn_blocking(move||list_archive(&rows,remote)).await.unwrap_or(Err(IO))
    };
    match response{Ok(v)=>(Code::OK,Json(v)),Err(e)=>routes::error(e)}
}

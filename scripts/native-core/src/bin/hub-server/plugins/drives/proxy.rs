use super::*;
mod file;
pub(super) async fn handle(Path(op):Path<String>,Query(q):Query<Params>,req:Request)->Response{
    match proxy(&op,q,req,false).await{
        Ok(response)=>response,
        Err(err)=>reply(Err(err)).into_response()
    }
}
pub(in crate::plugins) async fn proxy(op:&str,q:Params,req:Request,relay:bool)->Result<Response>{
    if relay&&(req.method()!=Method::GET||!matches!(op,"list"|"search"|"file")){return Err(DENIED)}
    if !relay&&!crate::sessions::local(req.headers()){return Err(DENIED)}
    let d=by_id(q.get("d").map_or("",String::as_str))?;
    let value=|k:&str|q.get(k).map_or("",String::as_str);
    let method=req.method().clone();
    if op=="file"{
        let path=input::path(value("path"),false)?;
        return file::serve(d,&path,value("overwrite")=="1",req).await
    }
    let upstream=match (method,op){
        (Method::GET,"info"|"jobs")=>d.request(Method::GET,op)?,
        (Method::GET,"list"|"search")=>{
            let folder=input::path(value("path"),true)?;
            let mut r=d.request(Method::GET,op)?.query(&[("path",folder)]);
            if op=="search"{
                let name=value("q");
                if name.is_empty()||name.len()>512||name.chars().any(char::is_control){return Err(BAD)}
                r=r.query(&[("q",name)]);
            }
            r
        }
        (Method::POST,"mkdir"|"delete"|"move"|"job/status")=>{
            let payload=axum::body::to_bytes(req.into_body(),65536).await.map_err(|_|LIMIT)?;
            let data=serde_json::from_slice(&payload).map_err(|_|BAD)?;
            d.request(Method::POST,op)?.json(&input::body(op,&data)?)
        }
        _=>return Err(UNKNOWN)
    };
    let mut data=client::value(upstream).await?;
    if matches!(op,"list"|"search"){
        let items=data["entries"].as_array_mut().ok_or(DOWN)?;
        if relay{for e in items.iter_mut(){
            if let Some(entry)=e.as_object_mut(){entry.retain(|k,_|matches!(k.as_str(),"name"|"path"|"size"|"dir"|"mtime"))}
        }}
        items.retain(|e|{
            let name=text(&e["name"]);
            !name.contains(['/','\\'])&&input::path(name,false).is_ok()&&
                (op!="search"||input::path(text(&e["path"]),false).is_ok())
        });
    }
    if relay{data=json!({"entries":data["entries"]})}
    Ok(Json(data).into_response())
}

use super::*;
pub(crate) fn alias(key:&str,path:&str)->String{
    let hash=crate::schedule::storage::digest(json!([key,path]).to_string().as_bytes());
    let name=Path::new(path).file_name().and_then(|n|n.to_str()).unwrap_or_default();
    format!("hub-file/{}/{name}",&hash[..32])
}
pub(super) fn resolve(key:&str,name:&str)->Result<String,Fail>{
    if !name.starts_with("hub-file/"){return Err(denied())}
    let data=read::entries(key,false)?;
    rows(&data["items"]).iter().map(|v|text(&v["path"]))
        .find(|path|alias(key,path)==name).map(String::from).ok_or_else(denied)
}
pub(crate) async fn request(h:Hub,url:&str,q:Params,b:Option<V>,input:HeaderMap)->Result<Response,Fail>{
    if url=="/api/artifact-reviews"{return reviews::run(h,q,b,true).await}
    let (key,_)=target::resolve(&h,&b.clone().unwrap_or_else(||json!(q)),false).await?;
    let download=url=="/api/artifact-file";
    let hide=url=="/api/artifacts/hide";
    spawn_blocking(move||{
        if let Some(body)=b{
            if !hide{return Err(denied())}
            let raw=resolve(&key,text(&body["path"]))?;
            return Ok(Json(storage::change(&key,|e|pins::hide(e,&raw))?).into_response())
        }
        if download{
            let raw=resolve(&key,q.get("path").ok_or_else(denied)?)?;
            let (file,info)=metadata::inspect(&metadata::listed(&key,&raw)?)?.ok_or_else(changed)?;
            return stream::artifact(file,&info,&input,&q)
        }
        if hide{return Err(denied())}
        let mut data=read::entries(&key,false)?;
        if q.get("details").is_some_and(|s|s=="1"){
            if let Some(items)=data["items"].as_array_mut(){crate::projects::details::verification::artifact::describe(&key,items)}
        }
        if let Some(items)=data["items"].as_array_mut(){
            for v in items{
                v["path"]=json!(alias(&key,text(&v["path"])));
                v["title"]=v["name"].clone();
                if let Some(obj)=v.get_mut("verification").and_then(V::as_object_mut){obj.remove("generationRunId");}
            }
        }
        Ok(([("cache-control","no-store")],Json(data)).into_response())
    }).await.map_err(|_|error())?
}

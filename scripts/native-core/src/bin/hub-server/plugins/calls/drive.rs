use super::*;
pub(super) fn path(leaf:&str)->Result<String>{
    let c=&cfg()?["source"];
    let base=c["root"].as_str().unwrap_or_else(||text(&c["dir"]));
    let root=drives::leaf(base,true)?;
    if root.is_empty(){Ok(leaf.into())}else if leaf.is_empty(){Ok(root)}
    else{Ok(format!("{root}/{leaf}"))}
}
async fn get(op:&str,rel:&str,max:usize)->Result<Vec<u8>>{
    let id=text(&cfg()?["source"]["drive"]);
    let mut r=drives::endpoint(id,Method::GET,op,&path(rel)?)?
        .timeout(Duration::from_secs(if max>=MAX{180}else{12})).send().await.map_err(|_|IO)?;
    if r.status()!=Code::OK{return Err(IO)}
    let mut raw=Vec::new();
    while let Some(chunk)=r.chunk().await.map_err(|_|IO)?{
        if raw.len()+chunk.len()>max{return Err(LIMIT)}
        raw.extend_from_slice(&chunk)
    }
    Ok(raw)
}
pub(super) async fn list(day:&str)->Result<Vec<V>>{
    let raw=get("list",day,2*1024*1024).await?;
    let mut data:V=serde_json::from_slice(&raw).map_err(|_|IO)?;
    if !data["entries"].is_array(){return Err(IO)}
    Ok(std::mem::take(data["entries"].as_array_mut().ok_or(IO)?))
}
pub(super) async fn meta(day:&str,name:&str)->Result<V>{
    let raw=get("file",&format!("{day}/{name}"),32768).await?;
    serde_json::from_slice(&raw).map_err(|_|IO)
}
pub(super) async fn audio(day:&str,name:&str)->Result<Vec<u8>>{
    get("file",&format!("{day}/{name}"),MAX).await
}
pub(super) async fn put(id:&str,path:&str,data:Vec<u8>,replace:bool)->Result<()>{
    let mut req=drives::endpoint(id,Method::PUT,"file",path)?;
    if replace{req=req.query(&[("overwrite","1")])}
    let r=req.header("x-drive","1").header("content-type","application/octet-stream")
        .body(data).send().await.map_err(|_|IO)?;
    match r.status(){
        Code::OK|Code::CREATED|Code::NO_CONTENT=>Ok(()),
        Code::CONFLICT=>Err(CONFLICT),
        _=>Err(IO)
    }
}

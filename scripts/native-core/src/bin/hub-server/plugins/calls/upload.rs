use super::*;
pub(super) async fn write(headers:HeaderMap,Query(q):Query<Params>,r:Request)->Response{
    render(save(headers,q,r.into_body()).await)
}
async fn save(headers:HeaderMap,q:Params,body:Body)->Result<V>{
    check(&headers)?;
    let day=paths::day(&q)?;
    let name=paths::leaf(q.get("name").ok_or(BAD)?)?.to_string();
    let side=name.strip_suffix(".json");
    if !paths::audio(side.unwrap_or(&name)){return Err(BAD)}
    let raw=to_bytes(body,if side.is_some(){32768}else{MAX}).await.map_err(|_|LIMIT)?;
    if raw.is_empty()||side.is_some()&&!serde_json::from_slice::<V>(&raw).is_ok_and(|v|v.is_object()){return Err(BAD)}
    let len=raw.len();
    if cfg()?["source"]["type"]=="drive"{
        let dest=drive::path(&format!("{day}/{name}"))?;
        drive::put(text(&cfg()?["source"]["drive"]),&dest,raw.to_vec(),false).await?;
    }else{
        let date=day.clone();
        let file=name.clone();
        task(move||{
            let root=paths::local()?;
            if !paths::exists(&root)?{return Err(IO)}
            let dir=root.join(date);
            paths::ensure(&dir)?;
            files::create(&dir.join(file),&raw).map_err(|_|CONFLICT)
        }).await?;
    }
    Ok(json!({"ok":true,"name":name,"date":day,"saved":format!("{day}/{name}"),"size":len}))
}

use super::*;

pub async fn list(h:HeaderMap,State(hub):State<Hub>,Query(q):Query<Params>)->Reply{
    local(&h)?;
    let (key,_)=target::resolve(&hub,&json!(q),false).await?;
    spawn_blocking(move||entries(&key,q.get("details").is_some_and(|v|v=="1")).map(Json)).await.map_err(|_|error())?
}
pub(super) fn entries(key:&str,details:bool)->Result<V,Fail>{
        let e=storage::read(key)?;
        let mut items=vec![];
        let mut missing=vec![];
        for p in rows(&e["pinned"]){
            let raw=text(&p["path"]);
            if !visible(&e,raw){continue}
            let Ok(path)=metadata::safe(raw)else{continue};
            let mut row=json!({"path":raw,"title":p["title"],"source":"pinned","addedAt":p["addedAt"],
                "linkedAt":p["addedAt"],"pinId":pin_id(key,p)});
            match metadata::inspect(&path){
                Ok(Some((_,V::Object(info))))=>{
                    row.as_object_mut().unwrap().extend(info);
                    items.push(row)
                }
                Ok(None)=>{
                    row["name"]=json!(path.file_name().and_then(|n|n.to_str()));
                    missing.push(row)
                }
                _=>{}
            }
        }
        linked::add(key,&e,&mut items);
        items.sort_by_key(|v|(v["source"]!="pinned",std::cmp::Reverse(v["mtime"].as_u64())));
        if details{crate::projects::details::verification::artifact::describe(key,&mut items)}
        let mut result=json!({"session":key,"items":items});
        if details{result["missing"]=V::Array(missing)}
        Ok(result)
}

pub async fn download(h:HeaderMap,State(hub):State<Hub>,Query(q):Query<Params>)->Result<Response,Fail>{
    local(&h)?;
    let (key,_)=target::resolve(&hub,&json!(q),false).await?;
    spawn_blocking(move||{
        let e=storage::read(&key)?;
        let want=q.get("path").ok_or_else(denied)?;
        if !visible(&e,want){return Err(denied())}
        let pinned=rows(&e["pinned"]).iter().any(|p|same(text(&p["path"]),want));
        if !pinned&&!rows(&entries(&key,false)?["items"]).iter().any(|p|same(text(&p["path"]),want)){return Err(denied())}
        let path=metadata::listed(&key,want)?;
        let (file,info)=metadata::inspect(&path)?.ok_or_else(changed)?;
        let dl=q.get("dl").is_some_and(|s|s=="1");
        if dl&&!pinned{
            let _=storage::change(&key,|entry|pins::put(entry,&key,&json!({"path":path,"via":"download"}),false));
        }
        stream::artifact(file,&info,&h,&q)
    }).await.map_err(|_|error())?
}

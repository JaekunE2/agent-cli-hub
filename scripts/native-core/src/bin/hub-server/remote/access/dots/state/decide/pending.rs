use super::*;
pub(super) fn create(mut v:V)->Result<V>{
    transaction(|d|{
        if d["mode"]!="ask"{return Err(CHANGED)}
        let key=text(&v["dispatchKey"]);
        let nonce=crate::hex(&Sha256::digest(v.to_string()));
        let reqs=rows(&d["reqs"]);
        if let Some(q)=reqs.iter().find(|q|q["status"]=="pending"&&
            ((!key.is_empty()&&q["dispatchKey"]==key)||q["nonce"]==nonce)){
            return Ok(json!({"ok":true,"pending":true,"request":q,"deduplicated":true}))
        }
        let n=d["seq"].as_u64().unwrap_or(0).checked_add(1).ok_or(IO)?;
        let id=format!("D{n}");
        if reqs.iter().any(|q|q["id"]==id){return Err(IO)}
        d["seq"]=n.into();
        let a=d["reqs"].as_array_mut().ok_or(IO)?;
        while a.len()>=60{
            let i=a.iter().position(|q|!matches!(text(&q["status"]),"pending"|"approved")).ok_or(CHANGED)?;
            a.remove(i);
        }
        v["id"]=id.into();
        v["status"]="pending".into();
        v["createdAt"]=iso().into();
        v["updatedAt"]=v["createdAt"].clone();
        v["title"]=text(&v["context"]).replace(['\n','\r']," ").chars().take(90).collect::<String>().into();
        v["nonce"]=nonce.into();
        a.push(v.clone());
        Ok(json!({"ok":true,"pending":true,"request":v}))
    })
}
pub(super) fn set(key:&str,from:&str,to:&str,reply:Option<&V>)->Result<V>{
    transaction(|d|{
        let q=d["reqs"].as_array_mut().ok_or(IO)?.iter_mut().find(|q|q["id"]==key).ok_or(INVALID)?;
        if q["status"]!=from{return Err(CHANGED)}
        if to=="approved"&&q["target"].is_null()&&q["forceNew"]!=true{return Err(DENIED)}
        q["status"]=to.into();q["updatedAt"]=iso().into();
        if let Some(v)=reply{q["term"]=label(&v["term"]).into()}
        Ok(q.clone())
    })
}

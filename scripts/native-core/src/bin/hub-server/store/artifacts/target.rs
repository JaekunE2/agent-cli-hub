use super::*;
fn valid(s:&str)->bool{
    !s.is_empty()&&s.len()<=256&&!matches!(s,"__proto__"|"prototype"|"constructor"|"."|"..")&&
        s.bytes().all(|b|b.is_ascii_alphanumeric()||b".-_:@".contains(&b))
}
pub(super) fn key(t:&V)->Option<String>{
    let sid=text(&t["sessionId"]);
    if valid(sid){return Some(sid.into())}
    let id=text(&t["id"]);
    let at=t["startedAt"].as_u64()?;
    valid(id).then(||format!("term:{id}:{at}"))
}
pub(super) async fn resolve(h:&Hub,b:&V,root:bool)->Result<(String,Option<String>),Fail>{
    let sid=text(&b["session"]);
    let term=text(&b["term"]);
    if !sid.is_empty()&&!valid(sid){return Err(denied())}
    if !term.is_empty()||root{
        let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|error())?;
        let mut found=terms.iter().filter(|t|t["exited"].is_null()&&
            if term.is_empty(){!sid.is_empty()&&t["sessionId"]==sid}else{t["id"]==term});
        if let Some(t)=found.next(){
            if found.next().is_some()||!sid.is_empty()&&t["sessionId"]!=sid{return Err(denied())}
            let key=key(t).ok_or_else(denied)?;
            return Ok((key,t["cwd"].as_str().map(String::from)))
        }
        if sid.is_empty(){return Err(denied())}
    }
    if !valid(sid){return Err(denied())}
    let cwd=if root{
        let id=sid.to_owned();
        Some(spawn_blocking(move||crate::history::resume_source(&id)).await.map_err(|_|error())?.ok_or_else(denied)?.1)
    }else{None};
    Ok((sid.into(),cwd))
}

use super::*;
fn number(v:&V)->String{
    v.as_str().map(String::from).or_else(||v.as_u64().map(|n|n.to_string())).unwrap_or_default()
}
fn term_key(dir:&str,t:&V)->String{
    hash(json!([dir,number(&t["id"]),number(&t["startedAt"]),null,null,null,null]))
}
pub(super) fn keys(b:&V,terms:&[V])->Result<Scope>{
    let live=|t:&&V|t["exited"].is_null()&&t["remoteRun"]!=true&&!number(&t["startedAt"]).is_empty();
    let hidden=policy::read().ok_or(IO)?.hidden;
    let id=number(&b["term"]);
    if !id.is_empty(){
        let t=terms.iter().filter(live).find(|t|number(&t["id"])==id&&number(&t["startedAt"])==number(&b["startedAt"])).ok_or(MISSING)?;
        let sid=text(&t["sessionId"]);
        if hidden.contains(sid)||b["linkedSid"].is_string()&&b["linkedSid"]!=sid{return Err(MISSING)}
        let dir=root(&t["cwd"])?;
        let mut out=vec![term_key(&dir,t)];
        if !sid.is_empty(){out.insert(0,hash(json!([dir,"","",sid,null,null,null])))}
        return Ok(Scope{dir:dir.into(),keys:out})
    }
    let sid=text(&b["sid"]);
    if sid.is_empty()||hidden.contains(sid){return Err(MISSING)}
    let related=terms.iter().filter(live).filter(|t|t["sessionId"]==sid).collect::<Vec<_>>();
    let dir=if crate::structured::valid_id(sid){
        root(&crate::structured::directory(sid).ok_or(MISSING)?)?
    }else if crate::history::gemini::valid(sid){
        let src=crate::history::catalog::lookup(sid).ok_or(MISSING)?;
        root(&V::String(crate::history::gemini::preview(&src).ok_or(MISSING)?.cwd))?
    }else if let Some(t)=related.first(){root(&t["cwd"])?}else{
        root(&V::String(crate::history::resume_source(sid).ok_or(MISSING)?.1))?
    };
    let mut out=vec![hash(json!([dir,"","",sid,null,null,null]))];
    for t in related{
        if root(&t["cwd"])?!=dir{return Err(MISSING)}
        out.push(term_key(&dir,t))
    }
    Ok(Scope{dir:dir.into(),keys:out})
}

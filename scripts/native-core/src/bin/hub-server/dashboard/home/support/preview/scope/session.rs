use super::*;
fn number(v:&V)->String{
    v.as_str().map(String::from).or_else(||v.as_u64().map(|n|n.to_string())).unwrap_or_default()
}
fn term_key(dir:&str,t:&V)->String{
    hash(json!([dir,number(&t["id"]),number(&t["startedAt"]),null,null,null,null]))
}
fn session(t:&V)->Option<(String,String)>{
    let agent=text(&t["agent"]);
    (crate::chat::console::eligible(t)&&matches!(agent,"codex"|"claude"|"agy")&&
        (t["remoteRun"].is_null()||t["remoteRun"]==false)&&t["retiring"]!=true)
        .then(||(text(&t["sessionId"]).to_owned(),agent.to_owned()))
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
        return Ok(Scope{dir:dir.into(),keys:out,session:session(t)})
    }
    let sid=text(&b["sid"]);
    if sid.is_empty()||hidden.contains(sid){return Err(MISSING)}
    let related=terms.iter().filter(live).filter(|t|t["sessionId"]==sid).collect::<Vec<_>>();
    let mut owner=None;
    let dir=if crate::structured::valid_id(sid){
        root(&crate::structured::directory(sid).ok_or(MISSING)?)?
    }else if crate::history::gemini::valid(sid){
        let src=crate::history::catalog::lookup(sid).ok_or(MISSING)?;
        root(&V::String(crate::history::gemini::preview(&src).ok_or(MISSING)?.cwd))?
    }else if let Some(t)=related.first(){
        if related.len()==1{owner=session(t)}
        root(&t["cwd"])?
    }else{
        let (agent,cwd)=crate::history::resume_source(sid).ok_or(MISSING)?;
        if matches!(agent,"codex"|"claude"|"agy")&&!terms.iter().any(|t|t["sessionId"]==sid){
            owner=Some((sid.to_owned(),agent.to_owned()))
        }
        root(&V::String(cwd))?
    };
    let mut out=vec![hash(json!([dir,"","",sid,null,null,null]))];
    for t in related{
        if root(&t["cwd"])?!=dir{return Err(MISSING)}
        out.push(term_key(&dir,t))
    }
    Ok(Scope{dir:dir.into(),keys:out,session:owner})
}

#[cfg(test)]
#[test]
fn preview_learning_requires_a_local_agent(){
    let sid="aaaaaaaa-bbbb-cccc-dddd-000000000001";
    for agent in ["claude","codex","agy"]{
        let t=json!({"pid":1,"sessionId":sid,"agent":agent});
        assert_eq!(session(&t),Some((sid.into(),agent.into())));
        for field in ["remoteRun","operator","retiring","appSession"]{
            let mut blocked=t.clone();
            blocked[field]=true.into();
            assert!(session(&blocked).is_none());
        }
    }
}

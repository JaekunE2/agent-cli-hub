use super::*;
fn normalized(s:&str)->String{s.to_lowercase().split_whitespace().collect()}
pub(in super::super) fn target(list:&[V],b:&V)->Result<Option<V>>{
    let query=text(&b["query"]).trim();
    let sid=text(&b["sessionId"]);
    let direct=b["termId"].is_number()||!text(&b["termId"]).is_empty();
    if b["forceNew"]==true||matches!(query,"new"|"새 세션"){
        if direct||!sid.is_empty(){return Err(INVALID)}
        return Ok(None)
    }
    if direct||query.starts_with("t:"){
        let key=term(if direct{&b["termId"]}else{&b["query"]})?;
        let t=list.iter().find(|t|id(t)==key).ok_or(MISSING_TERM)?;
        if !sid.is_empty()&&t["sessionId"]!=sid{return Err(CHANGED)}
        return Ok(Some(t.clone()))
    }
    if !sid.is_empty(){
        let mut iter=list.iter().filter(|t|t["sessionId"]==sid);
        let t=iter.next().ok_or(MISSING_TERM)?;
        if iter.next().is_some(){return Err(CHANGED)}
        return Ok(Some(t.clone()))
    }
    if query.is_empty(){return Ok(None)}
    let q=normalized(query);
    let d=groups()?;
    let a=&d["assignments"];
    let mut exact=vec![];
    let mut partial=vec![];
    for t in list{
        let key=format!("term:{}",id(t));
        let gid=a.get(&key).unwrap_or(&a[format!("sid:{}",text(&t["sessionId"]))]);
        let group=rows(&d["groups"]).iter().find(|g|!gid.is_null()&&g["id"]==*gid).map_or("",|g|text(&g["name"]));
        let names=[group,text(&t["title"]),text(&t["customTitle"]),text(&t["sessionName"]),text(&t["liveTitle"])].map(normalized);
        if names.contains(&q){exact.push(t)}
        else if names.iter().any(|n|n.contains(&q)){partial.push(t)}
    }
    let found=if exact.is_empty(){partial}else{exact};
    match found.as_slice(){
        []=>Err(MISSING_TERM),
        [v]=>Ok(Some((**v).clone())),
        _=>Err((Code::CONFLICT,"여러 세션이 일치합니다. t:ID를 지정하세요."))
    }
}

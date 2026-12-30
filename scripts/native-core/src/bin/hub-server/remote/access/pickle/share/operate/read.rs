use super::*;
pub(super) fn fetch(h:&Hub,b:&V,t:&V,g:&V,q:V)->Result<V>{
    let mut out=grant::describe(t,g);
    let sid=text(&t["sessionId"]);
    let n=b["n"].as_u64().unwrap_or(6).clamp(1,20) as usize;
    if !sid.is_empty(){
        let args=HashMap::from([("id".into(),sid.to_owned()),("limit".into(),n.to_string())]);
        let chat=crate::history::transcript::read(&args,true).ok_or(ABSENT)?;
        if chat["hidden"]==true{return Err(DENY)}
        let messages=rows(&chat["messages"]);
        let last=&messages[messages.len().saturating_sub(n)..];
        out["messages"]=last.iter().filter(|m|matches!(text(&m["role"]),"assistant"|"user"))
            .map(|m|json!({"role":m["role"],"at":m["ts"],"text":clean(text(&m["text"]),6000)})).collect()
    }
    if b["screen"]==true||sid.is_empty(){
        let mut params:HashMap<String,String>=q.as_object().ok_or(IO)?.iter().map(|(k,v)|
            (k.clone(),v.as_str().map_or_else(||v.to_string(),str::to_owned))).collect();
        params.insert("lines".into(),"60".into());
        let (code,Json(result))=Handle::current().block_on(crate::read::screen(State(h.clone()),Query(params)));
        if !code.is_success(){return Err(COLLISION)}
        out["screen"]=clean(&rows(&result["lines"]).iter().map(text).collect::<Vec<_>>().join("\n"),12000).into()
    }
    crate::library::remote::redact(&mut out,&h.auth.token);
    crate::relay::redact(&mut out);
    Ok(out)
}

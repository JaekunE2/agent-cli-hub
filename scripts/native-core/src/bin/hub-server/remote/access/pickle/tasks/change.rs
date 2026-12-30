use super::*;
fn watch(it:&mut V,t:&str,on:bool)->Result<()>{
    if !term(t){return Err(INVALID)}
    let mut all=rows(&it["watch"]).to_vec();
    if on&&!all.iter().any(|v|v==t){all.push(t.into())}
    if !on{all.retain(|v|v!=t)}
    all.drain(..all.len().saturating_sub(8));
    it["watch"]=all.into();
    Ok(())
}
pub(super) fn run(db:&mut V,op:&str,b:&V)->Result<V>{
    if matches!(op,"new"|"add"){return create(db,b,op=="new")}
    if op=="reset-poll"{db.as_object_mut().ok_or(IO)?.remove("fastPoll");return Ok(V::Null)}
    let i=index(db,text(&b["id"]))?;
    let mut it=db["items"][i].clone();
    let mut m=json!({"at":iso(),"from":"me"});
    let body=clean(text(&b["text"]),20000);
    let status=text(&b["status"]);
    match op{
        "reply"|"report"=>{
            if it["status"]=="dropped"{return Err(COLLISION)}
            if status.is_empty()&&body.is_empty(){return Err(INVALID)}
            m["from"]=if op=="report"{"gpt"}else{"pickle"}.into();
            if !status.is_empty(){
                if !matches!(status,"doing"|"done"|"blocked"){return Err(INVALID)}
                it["status"]=status.into();m["status"]=status.into();
            }else if it["status"]=="open"{it["status"]="doing".into()}
            if !body.is_empty(){m["text"]=body.into()}
        }
        "say"=>{
            if body.is_empty(){return Err(INVALID)}
            let t=text(&b["by"]);
            if term(t){watch(&mut it,t,true)?}
            m["text"]=body.into();
            if it["status"]!="dropped"{db["fastPoll"]=json!({"idle":0})}
            if matches!(text(&it["status"]),"done"|"blocked"){it["status"]="open".into()}
        }
        "status"=>{
            if !STATUSES.contains(&status){return Err(INVALID)}
            if it["status"]==status{return Ok(it)}
            it["status"]=status.into();m["status"]=status.into();
        }
        "watch"=>watch(&mut it,text(&b["term"]),b["on"]!=false)?,
        _=>return Err(ABSENT),
    }
    if op!="watch"{
        let mut messages=rows(&it["messages"]).to_vec();
        messages.push(m);
        messages.drain(..messages.len().saturating_sub(200));
        it["messages"]=messages.into();
        it["updatedAt"]=iso().into();
    }
    db["items"][i]=it.clone();Ok(it)
}
#[cfg(test)]
mod tests;

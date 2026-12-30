use super::*;
fn claim(c:&Room,id:&str,m:&V)->Result<V>{
    let mut row=members::card(m);
    row["id"]=json!(uid()?);
    row["taskId"]=json!(id);
    row["claimedAt"]=json!(c.at);
    Ok(row)
}
fn record(c:&mut Room,id:&str,v:&V,op:&str)->Result<()>{
    let mut entry=v.clone();
    entry["action"]=json!(op);
    entry["at"]=json!(c.at);
    if op=="release"{c.b["claims"].as_object_mut().ok_or_else(storage)?.remove(id);}
    else{
        if op=="transfer"{entry["previousOwner"]=c.b["claims"][id]["sessionId"].clone()}
        c.b["claims"][id]=v.clone()
    }
    list(&mut c.b["claimHistory"])?.push(entry);
    Ok(())
}
pub(super) fn set(c:&mut Room,id:&str,b:&V,release:bool)->Result<V>{
    let task=c.task(id)?;
    let old=c.b["claims"][id].clone();
    if release{
        if old.is_null(){return Ok(json!({"released":false,"taskId":id}))}
        if (c.remote||b["force"]!=true)&&c.actor(b)?["sessionId"]!=old["sessionId"]{return Err(forbidden())}
        record(c,id,&old,"release")?;
        return Ok(json!({"released":true,"taskId":id,"previousOwner":old["sessionId"]}))
    }
    let member=c.actor(b)?;
    if task["stage"]!="planned"{return Err(busy())}
    if old.is_object(){
        if member["sessionId"]!=old["sessionId"]{
            return Err(error(StatusCode::CONFLICT,"TASK_ALREADY_CLAIMED","다른 구성원이 담당 중입니다."))
        }
        return Ok(json!({"claim":old,"alreadyClaimed":true}))
    }
    let v=claim(c,id,member)?;
    record(c,id,&v,"claim")?;
    Ok(json!({"claim":v,"alreadyClaimed":false}))
}
pub(super) fn transfer(c:&mut Room,q:&V,to:&V)->Result<()>{
    let id=text(&q["taskId"]);
    let old=&c.b["claims"][id];
    if c.task(id)?["stage"]!="planned"||old["sessionId"]!=q["from"]["sessionId"]||
        old.get("id").unwrap_or(&old["claimedAt"])!=&q["claimId"]{return Err(busy())}
    let next=claim(c,id,to)?;
    record(c,id,&next,"transfer")
}

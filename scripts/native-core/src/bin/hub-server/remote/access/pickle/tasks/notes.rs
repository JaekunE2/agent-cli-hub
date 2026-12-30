use super::*;
pub(in super::super) fn transcript(item:&V,count:usize)->Result<()>{
    let id=text(&item["id"]);
    if !id.starts_with('F')||id.len()<2||!id[1..].bytes().all(|c|c.is_ascii_digit()){return Err(INVALID)}
    let pattern=regex::Regex::new(&format!(r"(?i)@{id}\b")).map_err(|_|INVALID)?;
    let message=format!("@{id} 받아쓰기 완료 ({count}자)");
    let _guard=WRITE.lock().map_err(|_|IO)?;
    let mut db=get()?;
    let mut changed=false;
    for t in db["items"].as_array_mut().ok_or(IO)?{
        let mentions=|v:&V|pattern.is_match(text(&v["text"]));
        if t["id"]==item["task"]||mentions(t)||rows(&t["messages"]).iter().any(mentions){
            changed|=append(t,&message)?
        }
    }
    if changed{file("tasks.json")?.save(&db)?}
    Ok(())
}
fn append(t:&mut V,s:&str)->Result<bool>{
    let messages=t["messages"].as_array_mut().ok_or(IO)?;
    if messages.iter().any(|m|m["from"]=="hub"&&m["text"]==s){return Ok(false)}
    let at=iso();
    messages.push(json!({"at":at,"from":"hub","text":s}));
    messages.drain(..messages.len().saturating_sub(200));
    t["updatedAt"]=at.into();
    Ok(true)
}
#[cfg(test)]
#[test]
fn log_once_without_reopening_completed_work(){
    let mut t=json!({"messages":[],"status":"done"});
    assert!(append(&mut t,"@F2 받아쓰기 완료").unwrap());
    assert!(!append(&mut t,"@F2 받아쓰기 완료").unwrap());
    assert_eq!(t["status"],"done");
    assert_eq!(rows(&t["messages"]).len(),1)
}

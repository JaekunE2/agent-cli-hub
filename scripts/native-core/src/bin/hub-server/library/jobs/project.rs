use super::*;

// Called from a blocking task, after releasing the project memory lock.
pub(crate) fn collect(h:&Hub,cwd:&Path,key:&str,agent:&str,turn:&str,answer:&str)->Result<(),String>{
    let _lock=GATE.blocking_lock();
    let c=config::load()?;
    let proj=&c.raw["projects"][key];
    let target=if valid(proj){proj}else{&c.raw["defaultAgent"]};
    if c.external||!valid(target){return Ok(())}
    let include_req=if valid(proj){c.raw["includeRequests"][key]==true}
        else if let Some(v)=c.raw["includeRequests"].get(key){v==true}
        else{c.raw["defaultIncludeRequests"]==true};
    let body=if include_req{turn}else{answer};
    if body.encode_utf16().count()<12{return Ok(())}
    let suffix=digest(format!("{}\n{body}",cwd.to_string_lossy()).as_bytes());
    let title=format!("작업 기록 {agent} {}",&suffix[..16]);
    let id=format!("raw/{title}.md");
    let folder=c.root.join("raw");
    let old=if files::directory(&folder)?{files::read(&c.root.join(&id),65536)?}else{None};
    if let Some(bytes)=old{
        if bytes!=body.as_bytes(){return Err(STALE.into())}
    }else{
        save::run(&c,&json!({"action":"save","category":"raw","title":title,"text":body}),&h.auth.token)?;
    }
    let mut queue=Queue::load(&c)?;
    let hash=digest(body.as_bytes());
    if queue.rows.iter().any(|r|r["binding"]==c.binding&&r["id"]==id&&r["hash"]==hash){return Ok(())}
    queue.add(&c,&json!({"id":id,"hash":hash}),target)?;
    queue.save()?;
    drop(_lock);
    wake(h.clone());
    Ok(())
}

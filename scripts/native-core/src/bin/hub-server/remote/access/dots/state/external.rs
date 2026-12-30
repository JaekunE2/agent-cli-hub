use super::*;
pub(in super::super) fn mode()->Result<String>{Ok(text(&db()?["mode"]).to_owned())}
pub(in super::super) fn external(h:&Hub,op:&str,b:&V)->Result<V>{
    let d=db()?;
    let mut out=json!({"ok":true,"mode":d["mode"],"port":bridge::info()["port"]});
    if op=="health"{
        out["grants"]=rows(&d["grants"]).len().into();
        out["pending"]=rows(&d["reqs"]).iter().filter(|q|q["status"]=="pending").count().into();
        return Ok(out)
    }
    let list=live(h)?;
    if op=="sessions"{
        out["liveTerms"]=list.iter().filter(|t|permitted(&d,t)).map(|t|json!({
            "id":label(t),"agent":t["agent"],"title":t["title"],"status":t["status"]
        })).collect();
        out["reqs"]=rows(&d["reqs"]).iter().map(|r|json!({"id":r["id"],"title":r["title"],"status":r["status"]})).collect();
        return Ok(out)
    }
    let key=query::term(b.get("id").unwrap_or(&b["termId"]))?;
    let t=list.iter().find(|t|id(t)==key).ok_or(MISSING_TERM)?;
    if !permitted(&d,t){return Err(DENIED)}
    if op=="read"{
        let count=b["lines"].as_u64().or_else(||text(&b["lines"]).parse().ok()).unwrap_or(80);
        let value=query::screen(h,t,count)?;
        return Ok(json!({"ok":true,"id":id(t),"lines":value.lines().collect::<Vec<_>>()}))
    }
    let s=b["text"].as_str().unwrap_or(text(&b["prompt"]));
    if s.trim().is_empty()||s.len()>24000||s.contains('\0'){return Err(INVALID)}
    let v=execute::write(h,t,s,&secret()?,b["submit"]!=false)?;
    Ok(json!({"ok":true,"queued":v["queued"],"queueId":v["queueId"]}))
}

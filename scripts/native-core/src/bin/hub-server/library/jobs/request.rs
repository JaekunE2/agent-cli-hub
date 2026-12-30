use super::*;
pub(in crate::library) fn run(c:&Config,b:&Value,token:&str)->Output{
    if c.external||b["binding"]!=c.binding{return Err(REFRESH.into())}
    let mut q=Queue::load(c)?;
    match text(&b["mode"]){
        ""=>return Ok(json!({"jobs":q.view(c)})),
        "enqueue"=>{
            if !valid(&b["agent"]){return Err(INPUT.into())}
            let items=b["sources"].as_array().filter(|v|(1..=500).contains(&v.len())).ok_or(INPUT)?;
            if !files::directory(&c.root)?{return Err(STALE.into())}
            let mut scan=scan::collect(&c.root,token)?;
            sources::inspect(&mut scan.pages);
            for source in items{
                let name=text(&source["id"]).strip_prefix("raw/").and_then(|s|s.strip_suffix(".md")).ok_or(INPUT)?;
                if name.contains('/')||!(1..=74).contains(&name.encode_utf16().count())||
                    !scan.pages.iter().any(|p|p["id"]==source["id"]&&p["sourceHash"].is_string()&&p["sourceHash"]==source["hash"]){
                    return Err(STALE.into())
                }
                q.add(c,source,&b["agent"])?;
            }
        }
        mode@("retry"|"cancel")=>{
            let i=q.rows.iter().position(|r|r["binding"]==c.binding&&r["key"]==b["key"]).ok_or(INPUT)?;
            let other=q.rows.iter().any(|r|r["binding"]==c.binding&&r["id"]==q.rows[i]["id"]&&active(r));
            let r=&mut q.rows[i];
            if mode=="cancel"&&active(r){
                r["cancelled"]=json!(true);
                if r["state"]=="running"{r["status"]=json!("현재 요청 후 중단")}
                else{r["state"]=json!("cancelled");r["status"]=json!("중단됨")}
            }
            if mode=="retry"&&!other&&matches!(r["state"].as_str(),Some("failed"|"cancelled")){
                r["state"]=json!("queued");
                r["cancelled"]=json!(false);
                r["status"]=json!("다시 대기 중");
            }
        }
        _=>return Err(INPUT.into())
    }
    q.save()?;
    Ok(json!({"jobs":q.view(c)}))
}

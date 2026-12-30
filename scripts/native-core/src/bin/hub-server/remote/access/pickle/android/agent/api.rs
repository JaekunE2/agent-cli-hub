use super::*;
pub(in super::super) async fn handle(h:&Hub,c:Bridge,m:&Method,op:&str,q:&Params,b:&V)->Result<Response>{
    if *h.stop.borrow(){return Err(IO)}
    if *m==Method::POST&&op=="run"{return start(h,c,b)}
    if *m==Method::GET&&op=="backends"{
        let (set,cfg)=backend_info()?;
        let mut list=vec![];
        for (k,v) in set.as_object().ok_or(INVALID)?{
            let ext=v["kind"]!="ollama";
            if ext&&(c.remote||cfg["allowExternal"]!=true){continue}
            list.push(json!({"id":k,"model":v["model"],"kind":v["kind"],"external":ext,"text_model":v["textModel"]}))
        }
        return Ok(respond(Ok(json!({"default":cfg["backend"],"backends":list}))))
    }
    let all:Vec<_>=RUNNING.lock().map_err(|_|IO)?.iter().rev().filter(|v|v.matches(&c)).cloned().collect();
    if *m==Method::GET&&op=="runs"{
        let runs:Vec<_>=all.iter().map(|r|r.read(0)).collect();
        return Ok(respond(Ok(json!({"runs":runs}))))
    }
    let id=b["id"].as_str().or_else(||q.get("id").map(String::as_str));
    let r=all.into_iter().find(|r|id.is_none_or(|s|s==r.id)).ok_or(ABSENT)?;
    if *m==Method::POST&&op=="stop"{
        r.stop.send_replace(true);
        let status=if *r.done.borrow(){r.read(0)["status"].clone()}else{"stopping".into()};
        return Ok(respond(Ok(json!({"ok":true,"id":r.id,"status":status}))))
    }
    if *m!=Method::GET{return Err(ABSENT)}
    if op=="screen.jpg"{
        let data=r.image.lock().map_err(|_|IO)?.clone().ok_or(ABSENT)?;
        return Ok(([("content-type","image/jpeg"),("cache-control","no-store")],data).into_response())
    }
    if op!="status"{return Err(ABSENT)}
    let mut done=r.done.subscribe();
    let n=q.get("wait").and_then(|s|s.parse::<u64>().ok()).unwrap_or(0).min(170);
    if n>0&&!*done.borrow(){let _=tokio::time::timeout(Duration::from_secs(n),done.changed()).await;}
    let tail=q.get("log").map(|s|if s=="all"{100}else{s.parse().unwrap_or(10)}).unwrap_or(10);
    Ok(respond(Ok(r.read(tail))))
}

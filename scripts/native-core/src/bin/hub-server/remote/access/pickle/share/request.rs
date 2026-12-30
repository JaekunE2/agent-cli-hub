use super::*;
pub(super) fn stale(r:&V)->bool{
    chrono::DateTime::parse_from_rfc3339(text(&r["createdAt"])).ok()
        .is_none_or(|ts|!(0..86400000).contains(&(now() as i64-ts.timestamp_millis())))
}
pub(super) fn create(h:&Hub,b:&V)->Result<V>{
    let input=b.get("prompt").or_else(||b.get("text")).and_then(V::as_str).ok_or(INVALID)?;
    let body=clean(input,MAX_BODY);
    if body.is_empty()||input.chars().count()>MAX_BODY{return Err(INVALID)}
    let mut title=clean(text(&b["title"]),60);
    if title.is_empty(){title=body.lines().next().unwrap_or("").chars().take(50).collect()}
    let cfg=mode()?;
    let auto=cfg["sessions"]=="on";
    static CREATE:Mutex<()>=Mutex::new(());
    let guard=CREATE.lock().map_err(|_|IO)?;
    if rows(&db()?["reqs"]).iter().filter(|r|r["status"]=="pending"&&!stale(r)).count()>=5{return Err(COLLISION)}
    let task=if text(&b["task"]).is_empty(){
        tasks::change(h,"new",&json!({"title":title,"text":body,"status":if auto{"doing"}else{"blocked"}}))?["id"].clone()
    }else{
        let data=tasks::get()?;
        let t=tasks::find(&data,text(&b["task"]))?;
        if t["status"]=="dropped"{return Err(COLLISION)}
        t["id"].clone()
    };
    let req=update(h,|d|{
        let n=d["seq"].as_u64().unwrap_or(0).checked_add(1).ok_or(IO)?;
        d["seq"]=n.into();
        let mut v=json!({"id":format!("S{n}"),"title":title,"prompt":body,"task":task,"createdAt":iso(),
            "status":if auto{"approved"}else{"pending"}});
        v["title"]=title.replace(['\n','\t']," ").into();
        let requests=d["reqs"].as_array_mut().ok_or(IO)?;
        for r in requests.iter_mut(){
            if r["status"]=="pending"&&stale(r){r["status"]="expired".into()}
        }
        if requests.iter().filter(|r|r["status"]=="pending").count()>=5{return Err(COLLISION)}
        if requests.iter().any(|r|r["id"]==v["id"]){return Err(COLLISION)}
        requests.push(v.clone());Ok(v)
    })?;
    if !auto{
        if let Err(e)=approval::ask(h,&req,&body){
            let _=decide(h,text(&req["id"]),false);
            return Err(e)
        }
    }
    drop(guard);
    let id=text(&req["id"]);
    let out=if auto{launch::open(h,id)?}else{req};
    Ok(json!({"ok":true,"id":out["id"],"task":out["task"],"status":out["status"],"term":out["term"]}))
}
pub(super) fn decide(h:&Hub,id:&str,ok:bool)->Result<V>{
    if ok{mode()?;}
    let r=update(h,|d|{
        let r=d["reqs"].as_array_mut().ok_or(IO)?.iter_mut().find(|r|r["id"]==id).ok_or(ABSENT)?;
        if r["status"]!="pending"{return Err(COLLISION)}
        let next=if stale(r){"expired"}else if ok{"approved"}else{"denied"};
        approval::resolve(r,next)?;
        r["status"]=next.into();
        r["decidedAt"]=iso().into();r["decidedBy"]="hub".into();Ok(r.clone())
    })?;
    if r["status"]=="approved"{launch::open(h,id)}else{Ok(r)}
}

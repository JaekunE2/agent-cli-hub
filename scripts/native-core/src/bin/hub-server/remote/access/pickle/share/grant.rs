use super::*;
pub(super) fn row(t:&V,by:&str)->V{
    json!({"term":label(t),"startedAt":t["startedAt"],"pid":t["pid"],"sessionId":t["sessionId"],"agent":t["agent"],"by":by,"at":iso()})
}
fn bound(g:&V,t:&V)->bool{
    g["term"]==label(t)&&g["startedAt"]==t["startedAt"]&&g["startedAt"].is_u64()&&g["pid"].is_u64()&&g["pid"]==t["pid"]&&g["agent"]==t["agent"]&&
        (text(&g["sessionId"]).is_empty()||g["sessionId"]==t["sessionId"])
}
pub(super) fn check(cfg:&V,d:&V,t:&V)->Result<V>{
    if cfg["sessions"]=="off"||t["operator"]==true||!t["exited"].is_null(){return Err(DENY)}
    if let Some(g)=rows(&d["grants"]).iter().find(|g|g["term"]==label(t)){
        if !bound(g,t){return Err(DENY)}
        return Ok(g.clone())
    }
    if cfg["shareAll"]==true&&!rows(&d["excluded"]).iter().any(|g|bound(g,t)){return Ok(row(t,"user-all"))}
    Err(DENY)
}
pub(super) fn list(h:&Hub)->Result<V>{
    let d=db()?;
    let cfg=mode()?;
    let mut out=vec![];
    for t in live(h)?{
        if let Ok(g)=check(&cfg,&d,&t){
            let mut item=describe(&t,&g);
            crate::library::remote::redact(&mut item,&h.auth.token);
            out.push(item)
        }
    }
    let requests:Vec<_>=rows(&d["reqs"]).iter().rev().take(20).map(|r|json!({"id":r["id"],"title":r["title"],
        "status":r["status"],"term":r["term"],"task":r["task"]})).collect();
    Ok(json!({"mode":cfg["sessions"],"share_all":cfg["shareAll"],"sessions":out,"requests":requests}))
}
pub(super) fn describe(t:&V,g:&V)->V{
    let state=if t["needsInput"]==true{"needs-input"}else if t["status"]=="busy"{"working"}else{"idle"};
    json!({"term":label(t),"title":t["title"],"state":state,"task":g["task"],"opened_by":if g["by"]=="pickle"{"pickle"}else{"user"}})
}
#[cfg(test)]
#[test]
fn prevent_id_reuse(){
    let t=json!({"id":"1","agent":"codex","startedAt":4,"pid":55,"sessionId":"first"});
    let g=row(&t,"user");
    assert!(bound(&g,&t));
    for k in ["sessionId","startedAt","agent","pid"]{
        let mut x=t.clone();x[k]=V::Null;
        assert!(!bound(&g,&x))
    }
}

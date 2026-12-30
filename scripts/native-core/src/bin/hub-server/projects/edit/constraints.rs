use super::*;
mod graph;
fn locked(t:&V)->bool{
    t["stage"]=="merge"||t["reviewStatus"]=="reviewing"||text(&t["reviewStatus"]).starts_with("merge-")
}
fn children<'a>(items:&'a [V],id:&V)->HashSet<&'a str>{
    items.iter().filter(|t|t["autoExclude"]!=true&&t["parentId"]==*id).map(|t|text(&t["id"])).collect()
}
fn changed(a:&V,b:&V)->bool{
    ["title","detail","kind","role","version","parentId"].iter().any(|k|text(&a[*k])!=text(&b[*k]))||
    ["checks","writePaths","after","prerequisites"].iter().any(|k|rows(&a[*k])!=rows(&b[*k]))
}
pub(super) fn check(p:&V,old:&V)->Result<()>{
    let before=rows(&old["tasks"]);
    let after=rows(&p["tasks"]);
    let map=after.iter().map(|t|(text(&t["id"]),t)).collect::<HashMap<_,_>>();
    let prior=before.iter().map(|t|(text(&t["id"]),t)).collect::<HashMap<_,_>>();
    for prev in before{
        let task=map.get(text(&prev["id"]));
        if task.is_none()&&(locked(prev)||prev["stage"]=="doing"&&prev["lastRun"].is_object()&&
            prev["lastRun"]["endedAt"].is_null()){return Err(FROZEN)}
        if !locked(prev){continue}
        let next=task.ok_or(FROZEN)?;
        let child=children(before,&prev["id"]);
        if changed(prev,next)||prev["stage"]!=next["stage"]||old["reviewSettings"]!=p["reviewSettings"]||child!=children(after,&prev["id"])||
            old["execution"]["merge"]!=p["execution"]["merge"]{return Err(FROZEN)}
        let needs=prev.get("prerequisites").unwrap_or(&prev["after"]);
        for id in child.into_iter().chain(rows(needs).iter().map(text)){
            let Some(source)=prior.get(id).filter(|v|v["stage"]=="done")else{continue};
            let updated=map.get(id).ok_or(FROZEN)?;
            if updated["stage"]!="done"||changed(source,updated)||
                source["lastRun"]["startedAt"]!=updated["lastRun"]["startedAt"]||
                ["lastOutput","reviewNote"].iter().any(|k|text(&source[*k])!=text(&updated[*k])){return Err(FROZEN)}
        }
    }
    graph::check(&map,p["autopilot"]==true)
}
#[test]
fn lock_inputs_only(){
    let p=json!({"tasks":[{"id":"a","stage":"done","lastOutput":"one"},
        {"id":"b","stage":"review","reviewStatus":"reviewing","after":["a"]},{"id":"c"}]});
    let mut q=p.clone();
    q["tasks"][2]["title"]=json!("other");
    assert!(check(&q,&p).is_ok());
    q["tasks"][0]["lastOutput"]=json!("two");
    assert!(check(&q,&p).is_err())
}

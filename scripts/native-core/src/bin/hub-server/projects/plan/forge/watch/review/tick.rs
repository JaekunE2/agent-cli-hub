use super::*;
pub(in crate::projects::plan::forge::watch) async fn collect(h:&Hub,old:&V)->Fetch<()>{
    let q=json!({"id":old["id"],"task":old["task"]});
    let t=target::select(h,true,&q,false).await.map_err(|_|CHANGED)?;
    if !active(&t)||t.project["currentVersion"]!=old["version"]||!old["seen"].is_array()||
        t.cwd!=old["cwd"]||key(&t)["key"]!=old["key"]{return Err(CHANGED)}
    let s=site::load(&t.cwd,false).await.ok_or(BAD)?;
    if s.head!=old["commit"]||s.base!=old["base"]||s.branch!=old["branch"]{return Err(CHANGED)}
    let _guard=claim(&s).map_err(|_|CHANGED)?;
    let data=action::inspect(&s,&h.auth.token).await?;
    if !matches(&t,old,&data){return Err(CHANGED)}
    let mut row=old.clone();
    let k=Kind::Review;
    for note in rows(&data["notes"]){
        if note["stale"]!=false||old["expanded"]!=true&&!note["id"].is_number()||
            rows(&row["seen"]).contains(&note["id"]){continue}
        let live=target::select(h,true,&q,false).await.map_err(|_|CHANGED)?;
        if !active(&live)||!matches(&live,&row,&data)||k.get(&row).await?!=row||
            site::load(&t.cwd,false).await.as_ref()!=Some(&s)||!site::clean(&s).await{return Err(CHANGED)}
        let (hub,d,n)=(h.clone(),data.clone(),note.clone());
        spawn_blocking(move||action::register(&hub,&live.project,&d,&n)).await.map_err(|_|BAD)??;
        let mut next=row.clone();
        next["seen"].as_array_mut().ok_or(BAD)?.push(note["id"].clone());
        k.save(&row,&next).await?;
        row=next;
    }
    Ok(())
}

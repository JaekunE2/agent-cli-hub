use super::*;
pub(in crate::git_review) fn run(h:&Hub,q:&V,remote:bool,terms:&[V],op:&str)->Result<V>{
    if q["force"]==true{return Err(DENIED)}
    let _lease=write::lock()?;
    let s=scope::Scope::resolve(q,remote,terms)?;
    let d=&root(&directory(&s.cwd)?)?;
    write::guard::refresh(h,&s,d,q)?;
    let (trees,stamp,_)=details(d,terms,&s)?;
    if q["treeKey"]!=stamp{return Err(STALE)}
    let ids=if op=="worktree/remove"{vec![q["path"].clone()]}else{
        q["paths"].as_array().ok_or(INVALID)?.clone()
    };
    if ids.is_empty()||ids.len()>trees.len(){return Err(INVALID)}
    let raw=worktrees(d).ok_or(FAILED)?;
    let mut todo=vec![];
    for id in ids{
        let i=trees.iter().position(|t|t["path"]==id&&t["safety"]=="safe").ok_or(DENIED)?;
        let item=raw.get(i).ok_or(STALE)?;
        let p=text(&item["path"]);
        let actual=if remote{scope::alias("worktree",&s.display,p)}else{p.to_string()};
        if id!=actual||todo.contains(&p)||session::same(Path::new(p),Path::new(d))||
            !Path::new(p).join(".git").is_file()||trees[i]["sourceKey"]!=crate::schedule::storage::digest(text(&item["head"]).as_bytes()){return Err(STALE)}
        todo.push(p);
    }
    let mut failed=vec![];
    for name in &todo{
        let (live,_)=tokio::runtime::Handle::current().block_on(h.host.display(&h.auth.token)).map_err(|_|FAILED)?;
        let ok=check(d,name,&live,&raw)&&git(d,&["worktree","remove","--",name]).is_ok();
        if !ok{
            let label=if remote{scope::alias("worktree",&s.display,name)}else{name.to_string()};
            failed.push(json!({"path":label,"error":"사용 중이거나 폴더 상태가 변경되었습니다."}));
        }
    }
    if op=="worktree/remove"&&!failed.is_empty(){return Err(STALE)}
    Ok(json!({"ok":true,"removedCount":todo.len()-failed.len(),"failed":failed}))
}
fn check(d:&str,p:&str,live:&[V],old:&[V])->bool{
    let Some(all)=worktrees(d)else{return false};
    let Some(mut v)=all.iter().skip(1).find(|t|t["path"]==p).cloned()else{return false};
    if all[0]!=old[0]||!old.contains(&v){return false}
    references::Use::from(live).check(&mut v);
    inspect::status(&mut v,d,text(&all[0]["head"]));
    v["safety"]=="safe"
}

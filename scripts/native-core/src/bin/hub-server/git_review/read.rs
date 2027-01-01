use super::*;
pub(super) fn peers(root:&str,terms:&[V],owner:&str)->usize{
    let base=Path::new(root);
    let mut seen=HashMap::new();
    terms.iter().filter(|t|target::eligible(t)&&target::key(t)!=owner).filter(|t|{
        let pin=target::current(t).1;
        let shared=[text(&t["cwd"]),pin.as_deref().unwrap_or("")].into_iter().any(|d|{
            let Ok(p)=files::absolute(d)else{return false};
            *seen.entry(p.clone()).or_insert_with(||{
                if !p.ancestors().any(|x|session::same(x,base)){return false}
                let Some(n)=p.ancestors().find(|n|n.join(".git").exists())else{return false};
                session::same(n,base)
            })
        });
        shared
    }).count()
}
pub(super) fn run(op:&str,q:&V,remote:bool,terms:&[V],write:bool)->Result<(V,Option<scope::Scope>)>{
    if op=="target"{
        if q["startedAt"].is_null(){return Err(STALE)}
        let t=target::owner(terms,text(&q["term"]),&q["startedAt"])?;
        if write{target::change(t,terms,q,remote)?}
        let s=scope::Scope::session(t,remote);
        return Ok((target::view(t,&s),Some(s)))
    }
    let s=scope::Scope::resolve(q,remote,terms)?;
    if matches!(op,"git-summary"|"edit-overlaps"|"impact"){
        return Ok((session::read(op,&s,q,terms)?,(!s.owner.is_empty()).then_some(s)))
    }
    let dir=directory(&s.cwd)?;
    let resolved=root(&dir);
    if op=="workspace"{
        return Ok((json!({"ok":true,"count":resolved.map_or(0,|r|peers(&r,terms,&s.owner))}),None))
    }
    let mut v=match (op,resolved){
        ("review",Ok(r))=>{
            let mut v=changes::review(&r,&s,q)?;
            if q["summary"]=="1"{
                v["checkpoints"]=if remote{json!([])}else{write::backup::list(&r).unwrap_or_else(|_|json!([]))};
            }else if q["view"]=="checkpoints"&&v["readOnly"]==false{
                v["checkpoints"]=write::backup::list(&r)?;
                v["singleFileRestore"]=json!(!s.remote);
                if let Some(id)=q.get("checkpointId"){
                    v["checkpointFiles"]=write::backup::last::selected(&r,&s,id)?;
                }
            }
            v["backups"]=json!(v["readOnly"]==false);
            v["treeOps"]=json!(v["readOnly"]==false);
            if q["view"]=="worktrees"&&v["treeOps"]==true{
                let (trees,key,counts)=trees::details(&r,terms,&s)?;
                v["worktreeDetails"]=json!(trees);
                v["worktreeCounts"]=counts;
                v["treeKey"]=json!(key);
            }
            v["shared"]=json!(peers(&r,terms,&s.owner));v
        }
        ("review",Err(_))=>json!({"ok":false,"notRepo":true,"error":"Git 저장소가 아닙니다."}),
        ("review-bundle",Ok(r)) if !remote=>changes::bundle(&r,q)?,
        ("last-turn",Ok(r))=>write::backup::last::read(&r,&s,q,terms)?,
        ("history",Ok(r))=>history::read(&r,&s,q)?,
        ("commit-files",Ok(r))=>history::files(&r,&s,q)?,
        ("diff",Ok(r))=>changes::diff(&r,&s,q)?,
        _=>return Err(INVALID)
    };
    if !s.owner.is_empty(){
        let t=terms.iter().find(|t|target::key(t)==s.owner).ok_or(STALE)?;
        if target::current(t).0!=s.rev{return Err(STALE)}
        if op=="review"{v["target"]=target::view(t,&s)}
    }
    Ok((v,(!s.owner.is_empty()).then_some(s)))
}

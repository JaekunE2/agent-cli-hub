use super::*;
use std::time::UNIX_EPOCH;
fn before(p:&Path,at:u64)->bool{
    let Some(m)=crate::history::files::plain(p)else{return false};
    m.modified().ok().and_then(|t|t.duration_since(UNIX_EPOCH).ok()).is_some_and(|t|t.as_millis()<=at as u128)
}
pub(in crate::git_review) fn capture(d:&str,s:&scope::Scope,event:&V)->Result<()>{
    let at=event["at"].as_u64().ok_or(STALE)?;
    let allowed=|path:&str|stats::allowed(path)&&crate::code::snapshot_path(&Path::new(d).join(path));
    let snapshot=||{
        let raw=git(d,&["status","--porcelain=v2","--branch","-z","--untracked-files=all","--ignore-submodules=dirty"])?;
        let mut v=changes::status::parse(&raw,true)?;
        if rows(&v,"staged").iter().any(|r|!allowed(text(&r["path"]))){return Err(DENIED)}
        for group in ["unstaged","untracked"]{
            v[group].as_array_mut().ok_or(FAILED)?.retain(|r|allowed(text(&r["path"])));
        }
        changes::seal(d,s,&mut v)?;
        Ok::<_,Failure>(v)
    };
    let v=snapshot()?;
    if !v["review"]["all"].is_string()||v["unsafeIndex"]==true{return Err(DENIED)}
    for part in ["staged","unstaged","untracked"]{
        for r in rows(&v,part){
            let path=text(&r["path"]);
            if !stats::allowed(path)||r["protected"]==true{return Err(DENIED)}
            let p=Path::new(d).join(path);
            if !p.starts_with(&s.cwd)||r["status"]!="D"&&!before(&p,at){return Err(CHANGED)}
        }
    }
    let head=text(&v["commits"][0]["hash"]);
    let clean=["staged","unstaged","untracked"].iter().all(|key|rows(&v,key).is_empty());
    let tree=if clean&&oid(head){
        git(d,&["rev-parse","--verify",&format!("{head}^{{tree}}")])?.trim().to_owned()
    }else{capture::anonymous(d,&v)?};
    if !oid(&tree){return Err(FAILED)}
    let _lock=lock()?;
    if snapshot()?!=v{return Err(CHANGED)}
    let last=catalog::list(d)?.into_iter().find(|r|r["source"]=="turn"&&r["termId"]==event["id"]&&
        r["termStartedAt"]==event["startedAt"]&&text(&r["sessionId"])==text(&event["sessionId"])&&r["branch"]==v["branch"]);
    if let Some(row)=last{
        if row["createdAt"].as_u64().unwrap_or(0)>at{return Ok(())}
        if row["headSha"]==head&&row["treeSha"]==tree&&catalog::tree(d,&row["id"]).is_ok(){return Ok(())}
    }
    let n=["staged","unstaged","untracked"].iter().map(|k|rows(&v,k).len()).sum::<usize>();
    let q=json!({"ownerTerm":event["id"],"ownerStarted":event["startedAt"],"sessionId":event["sessionId"]});
    let idx=Index::scratch(d)?;
    save::finish(&idx,&q,&v,None,&tree,n,"turn","작업 시작",at)?;
    Ok(())
}

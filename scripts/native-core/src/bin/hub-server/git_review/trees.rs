mod references;
mod inspect;
pub(super) mod remove;
use super::*;
pub(crate) fn worktrees(dir:&str)->Option<Vec<V>>{
    let raw=git(dir,&["worktree","list","--porcelain","-z"]).ok()?;
    let mut out=vec![];
    for record in raw.split("\0\0").filter(|r|!r.is_empty()){
        let mut data=json!({"branch":"","head":"","locked":false,"prunable":false,"isMain":out.is_empty()});
        for line in record.split('\0'){
            let (name,v)=line.split_once(' ').unwrap_or((line,""));
            match name{
                "worktree"=>{
                    let p=files::absolute(v).ok()?;
                    data["path"]=json!(p.to_str()?);
                    data["name"]=json!(p.file_name().unwrap_or_default().to_str()?);
                },
                "HEAD" if oid(v)=>data["head"]=json!(v),
                "branch"=>data["branch"]=json!(v.strip_prefix("refs/heads/").unwrap_or(v)),
                "locked"|"prunable"|"bare"|"detached"=>data[name]=json!(true),
                _=>()
            }
        }
        data["path"].as_str()?;
        out.push(data)
    }
    (!out.is_empty()).then_some(out)
}
pub(super) fn details(dir:&str,terms:&[V],s:&scope::Scope)->Result<(Vec<V>,String,V)>{
    let mut list=worktrees(dir).ok_or(FAILED)?;
    let base=text(&list[0]["head"]).to_owned();
    let refs=references::Use::from(terms);
    list[0]["safety"]=json!("main");
    for group in list[1..].chunks_mut(3){
        std::thread::scope(|t|{
            for v in group{
                refs.check(v);
                let base=&base;
                t.spawn(move||inspect::status(v,dir,base));
            }
        });
    }
    let stamp=crate::schedule::storage::digest(&serde_json::to_vec(&(&list,dir,s.rev,&s.owner)).map_err(|_|FAILED)?);
    for v in list.iter_mut(){
        let head=text(&v["head"]).chars().take(7).collect::<String>();
        if v["branch"]==""{v["branch"]=json!(format!("detached@{head}"))}
        v["sourceKey"]=json!(crate::schedule::storage::digest(text(&v["head"]).as_bytes()));
        v["head"]=json!(head);
        if s.remote{v["path"]=json!(scope::alias("worktree",&s.display,text(&v["path"])))}
    }
    let n=|k:&str|list.iter().filter(|v|v["safety"]==k).count();
    let counts=json!({"total":list.len(),"safe":n("safe"),"referenced":n("referenced"),"protected":n("protected")});
    Ok((list,stamp,counts))
}

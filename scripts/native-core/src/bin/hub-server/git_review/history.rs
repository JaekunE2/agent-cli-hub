use super::*;
mod parse;
mod commit;
mod graph;
pub(super) use commit::files;

pub(super) fn read(r:&str,s:&scope::Scope,q:&V)->Result<V>{
    let target=text(&q["ref"]);
    let after=text(&q["after"]);
    let skip=if q["skip"].is_null(){0}else{number(&q["skip"]).ok_or(INVALID)?};
    if skip>1000000||skip>0&&!oid(after){return Err(INVALID)}
    let refs=git(r,&["for-each-ref","--sort=-committerdate",
        "--format=%(objectname)%00%(refname)%00%(symref)%00%(if)%(worktreepath)%(then)1%(end)%00%(committerdate:unix)%00%(subject)",
        "refs/heads","refs/remotes"])?;
    let branches=parse::branches(&refs);
    if !target.is_empty()&&!branches.iter().any(|b|b["id"]==target){return Err(STALE)}
    let n=format!("--skip={}",skip.saturating_sub(1));
    let mut args=vec!["log","--topo-order","-n",if skip==0{"81"}else{"82"},&n,"--no-show-signature",
        "--no-patch","--decorate=full","-z","--format=%H%x00%h%x00%P%x00%an%x00%at%x00%s%x00%b%x00%D"];
    if target.is_empty(){
        args.push("--branches");
        if q["scope"]!="local"{args.push("--remotes")}
        args.extend(["--ignore-missing","HEAD"]);
    }else{args.push(target)}
    args.push("--");
    let data=git(r,&args)?;
    let mut commits=parse::commits(&data,&branches)?;
    if skip>0{
        if !commits.first().is_some_and(|v|v["hash"]==after){return Err(STALE)}
        commits.remove(0);
    }
    let more=commits.len()>80;
    commits.truncate(80);
    let mut result=json!({"ok":true,"mermaid":graph::chart(&commits),"root":s.label(r),"branches":branches,"commits":commits,"more":more});
    if let Some(base)=q["rows"].as_str(){
        let key=format!("git:{}:refs:{}:{target}:{skip}",s.remote,s.label(r));
        crate::desktop::rows::fields(&key,&mut result,base,vec!["branches".into(),"commits".into()]);
    }
    Ok(result)
}

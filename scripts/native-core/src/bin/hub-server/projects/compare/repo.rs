use super::*;
use edit::run::review::integrate::{repository,resolve::stage::Stage};
use details::verification;
mod paths;
mod tree;
pub(super) fn snapshot(cwd:&str,commit:&str,dir:&Path)->Checked<()>{
    let data=tree::files(cwd,commit)?;
    plan::snapshot::git::extract(cwd,&data,dir)
}
mod manifest;
mod commit;
mod publish;
pub(super) use publish::apply;
pub(super) use manifest::Input;
pub(super) use commit::{preview,render};

fn baseline(scope:&Scope)->Checked<V>{
    let dir=&scope.cwd;
    let info=git(dir,&["rev-parse","--show-toplevel","--show-prefix"]).ok_or_else(stale)?;
    let mut lines=info.lines();
    let root=files::absolute(lines.next().ok_or_else(stale)?).map_err(|_|stale())?;
    let prefix=lines.next().unwrap_or("");
    if !files::directory(&root).unwrap_or(false)||root.join(prefix)!=Path::new(dir)||
        !prefix.is_empty()&&(!prefix.ends_with('/')||!paths::safe(prefix.trim_end_matches('/'))){return Err(denied())}
    let path=root.to_str().ok_or_else(stale)?;
    let (sha,branch)=repository::inspect(path).ok_or_else(stale)?;
    if !repository::clean(path){return Err(err(StatusCode::CONFLICT,"변경을 커밋한 후 비교하세요."))}
    Ok(json!({"root":path,"prefix":prefix,"commit":sha,"branch":branch}))
}
fn trust(scope:&Scope,v:&mut V)->Checked<()>{
    let cwd=Path::new(&scope.cwd);
    let (trusted,hash)=if s(&v["path"]).is_empty()&&v["screen"].is_object(){
        (verification::candidate_trust(cwd).ok_or_else(denied)?,digest(v["screen"].to_string().as_bytes()))
    }else{verification::candidate_check(cwd,s(&v["path"])).ok_or_else(denied)?};
    v["trust"]=trusted;
    v["digest"]=json!(hash);
    Ok(())
}
pub(super) fn pin(scope:&Scope,v:&mut V)->Checked<()>{
    trust(scope,v)?;
    v["base"]=baseline(scope)?;
    Ok(())
}
pub(super) fn trusted(scope:&Scope,v:&V)->Checked<()>{
    if !scope.matches(v)||v["scope"]!=scope.basis()||v["native"]!=1{return Err(stale())}
    let mut check=pick(v,"path");
    check["screen"]=v["screen"].clone();
    trust(scope,&mut check)?;
    if ["trust","digest"].into_iter().any(|k|check[k]!=v[k]){return Err(stale())}
    Ok(())
}
pub(super) fn fresh(scope:&Scope,v:&V)->Checked<()>{
    trusted(scope,v)?;
    if baseline(scope)?!=v["base"]{return Err(stale())}
    Ok(())
}
fn workspace(v:&V)->&str{s(&v["base"]["root"])}
fn parent(v:&V)->&str{s(&v["base"]["commit"])}
fn prefix(v:&V)->&str{s(&v["base"]["prefix"])}
mod tests;
pub(crate) use tests::test_files;

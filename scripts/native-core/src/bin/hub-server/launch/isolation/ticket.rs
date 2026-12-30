use super::*;
mod rollback;
mod tracked;
pub(crate) struct Ticket{
    root:String,base:String,pub tree:PathBuf,pub cwd:PathBuf,pub branch:String,
}
fn git(dir:&str,args:&[&str])->Option<String>{
    let mut opts=vec!["-c","core.hooksPath=NUL","-c","submodule.recurse=false"];
    opts.extend_from_slice(args);
    crate::git_review::forge_git(dir,&opts)
}
fn prepare(cwd:&str)->Option<Ticket>{
    let raw=git(cwd,&["rev-parse","--show-toplevel","--show-prefix","HEAD",
        "--path-format=absolute","--git-dir","--git-common-dir"])?;
    let rows=raw.lines().collect::<Vec<_>>();
    let [root,prefix,base,local,common]=rows.as_slice()else{return None};
    if local!=common||!matches!(base.len(),40|64)||!base.bytes().all(|b|b.is_ascii_hexdigit()){return None}
    let path=files::absolute(root).ok()?;
    if path.components().any(|c|c.as_os_str().eq_ignore_ascii_case(".hub-worktrees"))||
        !files::directory(&path).ok()?||!files::directory(&files::absolute(local).ok()?).ok()?{return None}
    let rel=prefix.trim_end_matches('/');
    if !rel.is_empty()&&(rel.split('/').any(|p|matches!(p,""|"."|"..")||p.contains(['\\',':']))||
        git(root,&["cat-file","-t",&format!("{base}:{rel}")])?.trim()!="tree"){return None}
    let child=|root:&Path|if rel.is_empty(){root.to_owned()}else{root.join(rel)};
    if !child(&path).to_str()?.eq_ignore_ascii_case(files::absolute(cwd).ok()?.to_str()?){return None}
    let branch=format!("hub-branch-{}-{}",chrono::Utc::now().format("%Y%m%d%H%M%S"),&auth::random().ok()?[..10]);
    let container=path.join(".hub-worktrees");
    files::ensure(&container).ok()?;
    let tree=container.join(&branch);
    if tree.try_exists().ok()?{return None}
    Some(Ticket{root:(*root).into(),base:(*base).into(),cwd:child(&tree),tree,branch})
}
pub(super) fn create(cwd:&str)->Option<Ticket>{
    let t=prepare(cwd)?;
    git(&t.root,&["worktree","add","-b",&t.branch,t.tree.to_str()?,&t.base])?;
    Some(t)
}
impl Ticket{
    pub(super) fn tracked(&self)->bool{self.valid()&&self.copy_tracked().is_some()&&self.valid()}
    pub(super) fn valid(&self)->bool{
        files::directory(&self.cwd).unwrap_or(false)&&self.owned()==Some(true)
    }
}

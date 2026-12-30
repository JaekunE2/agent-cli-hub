use super::*;
use crate::git_review::forge_git as git;
use std::sync::LazyLock;
#[derive(Clone,Debug,PartialEq)]
pub(super) struct Site{
    pub lab:bool,pub repo:String,pub base:String,pub api:String,
    pub branch:String,pub head:String,pub cwd:String,
}
pub(super) fn escape(s:&str)->String{
    percent_encoding::utf8_percent_encode(s,percent_encoding::NON_ALPHANUMERIC).to_string()
}
pub(super) fn parse(url:&str,allow:&str)->Option<Site>{
    static REMOTE:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(
        r"(?i)^(?:https://|(?:ssh://)?git@)([a-z0-9_.-]+)[:/]([a-z0-9_.-]+(?:/[a-z0-9_.-]+)+?)(?:\.git)?/?$").unwrap());
    let parts=REMOTE.captures(url)?;
    let host=parts[1].to_ascii_lowercase();
    let repo=parts[2].strip_suffix(".git").unwrap_or(&parts[2]).to_string();
    let lab=host!="github.com";
    if lab&&!host.eq_ignore_ascii_case(allow)||!lab&&repo.split('/').count()!=2||
        repo.len()>1024||repo.split('/').any(|p|matches!(p,""|"."|"..")){return None}
    let base=format!("https://{host}/{repo}");
    let api=if lab{format!("https://{host}/api/v4/projects/{}",escape(&repo))}
        else{format!("https://api.github.com/repos/{repo}")};
    Some(Site{lab,repo,base,api,cwd:String::new(),branch:String::new(),head:String::new()})
}
pub(super) fn origin(cwd:&str,remote:bool)->Option<Site>{
    let raw=git(cwd,&["config","--get","remote.origin.url"])?;
    let host=std::env::var("GITLAB_HOST").unwrap_or_else(|_|"gitlab.com".into());
    parse(raw.trim(),if remote{"gitlab.com"}else{&host})
}
pub(super) fn read(cwd:&str,remote:bool)->Option<Site>{
    let mut s=origin(cwd,remote)?;
    s.head=crate::projects::git::head(cwd)?;
    s.branch=git(cwd,&["branch","--show-current"])?.trim().to_owned();
    s.cwd=cwd.to_owned();
    (!s.branch.is_empty()&&s.branch.len()<1024).then_some(s)
}
pub(super) async fn load(dir:&str,remote:bool)->Option<Site>{
    let path=dir.to_owned();
    spawn_blocking(move||read(&path,remote)).await.ok()?
}
pub(super) async fn clean(s:&Site)->bool{
    let cwd=s.cwd.clone();
    spawn_blocking(move||crate::projects::git::changes(&cwd).is_some_and(|(n,_)|n==0)).await.unwrap_or(false)
}

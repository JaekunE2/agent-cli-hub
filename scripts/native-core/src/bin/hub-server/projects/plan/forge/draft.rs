use super::*;
use crate::git_review::forge_git as git;
fn base(dir:&str)->String{
    if let Some(raw)=git(dir,&["symbolic-ref","--short","refs/remotes/origin/HEAD"]){
        if let Some(name)=raw.trim().strip_prefix("origin/"){return name.to_owned()}
    }
    ["main","master","dev_side","develop"].into_iter().find(|s|present(dir,s)).unwrap_or("main").into()
}
fn present(dir:&str,name:&str)->bool{
    git(dir,&["rev-parse","--verify","--end-of-options",&format!("refs/remotes/origin/{name}")]).is_some()
}
fn format_body(branch:&str,entries:&[&str],stats:&str)->String{
    let mut body=String::from("## 변경 요약");
    for entry in entries{body.push_str(&format!("\n- {entry}"))}
    if entries.is_empty(){body.push_str(&format!("\n- {branch} 브랜치 변경 사항"))}
    if !stats.trim().is_empty(){body.push_str(&format!("\n\n## Diff 통계\n```\n{}\n```",stats.chars().take(2000).collect::<String>()))}
    body
}
pub(super) fn make(dir:&str,token:&str)->Option<V>{
    let root=git(dir,&["rev-parse","--show-toplevel"])?;
    let cwd=root.trim();
    let branch=git(cwd,&["rev-parse","--abbrev-ref","HEAD"])?;
    let branch=branch.trim();
    let base=base(cwd);
    let dirty=crate::projects::git::changes(cwd)?.0;
    let before=if present(cwd,&base){format!("refs/remotes/origin/{base}")}else{"HEAD~1".into()};
    let range=format!("{before}..HEAD");
    let titles=git(cwd,&["log","--format=%s","-n","20",&range,"--"]).unwrap_or_default();
    let entries=titles.lines().map(str::trim).filter(|v|!v.is_empty()).collect::<Vec<_>>();
    let stats=git(cwd,&["diff","--no-ext-diff","--no-textconv","--stat",&range,"--"]).unwrap_or_default();
    let title=entries.first().copied().unwrap_or(branch);
    let body=format_body(branch,&entries,&stats);
    Some(json!({"ok":true,"root":cwd,"branch":branch,"base":base,"dirtyCount":dirty,
        "title":clean(title,token),"body":clean(&body,token),"commitCount":entries.len()}))
}
#[cfg(test)]
mod tests{
    use super::format_body;
    #[test]
    fn diff_stat_uses_backtick_fence(){
        let body=format_body("feat",&["first"]," file.rs | 2 +-");
        assert!(body.contains("## Diff 통계\n```\n file.rs | 2 +-\n```"));
        assert!(!body.contains("~~~"));
    }
}

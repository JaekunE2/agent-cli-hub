use super::*;
pub(in crate::projects) fn list(dir:&str,a:&str,b:&str,t:&V)->Option<Vec<String>>{
    let data=git(dir,&["diff","--no-ext-diff","--no-textconv","--no-renames","--name-only","-z",a,b,"--"])?;
    names(&data,t)
}
pub(super) fn names(data:&str,t:&V)->Option<Vec<String>>{
    let mut names=vec![];
    for name in data.split_terminator('\0'){
        if names.len()>=2000||!allowed(t,name){return None}
        names.push(name.to_owned());
    }
    Some(names)
}
pub(in crate::projects) fn allowed(t:&V,name:&str)->bool{
    if !crate::git_review::code_allowed(name)||name.is_empty()||name.contains(['\\',':'])||name.chars().any(char::is_control)||
        name.split('/').any(|p|matches!(p,""|"."|"..")||p.eq_ignore_ascii_case(".git")||p.eq_ignore_ascii_case(".hub-worktrees")){
        return false
    }
    rows(&t["writePaths"]).iter().any(|x|{
        let s=text(x).replace('\\',"/");
        let prefix=s.trim_end_matches('/');
        !prefix.is_empty()&&(name==prefix||name.strip_prefix(prefix).is_some_and(|s|s.starts_with('/')))
    })
}

use super::*;

pub(super) fn dirty(dir:&str,initial:bool)->Option<Vec<String>>{
    let mut args=vec!["status","--porcelain=v1","-z","--no-renames","--ignore-submodules=none","-uall"];
    if initial{args.extend(["--","."])}
    let out=git(dir,&args)?;
    out.split_terminator('\0').map(|s|{
        if s.len()<4||s.as_bytes()[2]!=b' '||matches!(s.get(..2)?,"DD"|"AU"|"UD"|"UA"|"DU"|"AA"|"UU"){return None}
        Some(s.get(3..)?.to_owned())
    }).collect()
}
pub(super) fn all(t:&V,base:&V)->Option<Vec<String>>{
    let dir=text(&t["worktreePath"]);
    let mut list=dirty(dir,false)?;
    if base["commit"]!=base["workHead"]{
        let out=git(dir,&["diff","--no-ext-diff","--no-textconv","--no-renames","--name-only","-z",
            text(&base["commit"]),text(&base["workHead"]),"--"])?;
        list.extend(out.split_terminator('\0').map(String::from));
    }
    list.sort_unstable();list.dedup();
    (list.len()<=5000).then_some(list)
}
fn key(s:&str)->String{
    icu_normalizer::ComposingNormalizerBorrowed::new_nfc().normalize(&s.replace('\\',"/")).to_lowercase()
}
pub(super) fn covers(t:&V,file:&str,overlap:bool)->bool{
    let path=key(file);
    rows(&t["writePaths"]).iter().any(|v|{
        let target=key(text(v).trim_end_matches('/'));
        let inside=|a:&str,b:&str|a.strip_prefix(b).is_some_and(|n|n.starts_with('/'));
        target==path||inside(&path,&target)||overlap&&inside(&target,&path)
    })
}
pub(super) fn alert(t:&V,base:&V,names:&[String])->V{
    for path in names{
        let Some(name)=path.strip_prefix(text(&base["prefix"]))else{return json!({})};
        if !crate::git_review::code_allowed(name)||name.contains(['\\',':'])||name.chars().any(char::is_control)||
            name.split('/').any(|p|matches!(p,""|"."|"..")||p.eq_ignore_ascii_case(".git")||p.eq_ignore_ascii_case(".hub-worktrees")){
            return json!({})
        }
        if !covers(t,name,false){return json!({"file":name.chars().take(240).collect::<String>()})}
    }
    V::Null
}

use super::*;
use crate::{git_review::forge_git as git,library::files,projects::git::head,schedule::storage::digest};
use std::path::Path;

// Null denotes an ordinary trusted folder. A Git folder that cannot be
// fingerprinted is unknown, never a second "clean" snapshot.
pub(crate) fn read(cwd:&str)->Option<V>{
    let root=Path::new(cwd);
    if !root.ancestors().any(|p|p.join(".git").try_exists().unwrap_or(true)){return Some(V::Null)}
    let prefix=git(cwd,&["rev-parse","--show-prefix"])?;
    let prefix=prefix.trim_end_matches(['\r','\n']);
    let commit=head(cwd);
    let raw=git(cwd,&["status","--porcelain=v1","-z","--no-renames","--ignore-submodules=none","-uall","--","."])?;
    let mut entries=vec![];
    let mut budget=32*1024*1024;
    for entry in raw.split_terminator('\0'){
        let path=entry.get(3..)?.strip_prefix(prefix)?;
        if entries.len()>=5000||!crate::git_review::code_allowed(path)||
            path.contains(['\\',':'])||path.split('/').any(|s|matches!(s,""|"."|"..")||s.eq_ignore_ascii_case(".git")){return None}
        let file=root.join(path);
        let status=entry.get(..2)?;
        let sha=match files::read(&file,budget).ok()?{
            Some(data)=>{budget-=data.len();digest(&data)}
            None if status.contains('D')=>String::from("deleted"),
            _=>return None
        };
        entries.push((path,format!("{status}:{sha}")));
    }
    if entries.is_empty(){return commit.map(V::String)}
    let index=git(cwd,&["diff","--no-ext-diff","--no-textconv","--cached","--no-abbrev","--raw","-z","--","."])?;
    entries.push(("",digest(index.as_bytes())));
    let keys=entries.iter().map(|(p,sha)|(*p,sha.as_str())).collect::<Vec<_>>();
    if head(cwd)!=commit{return None}
    Some(json!({"head":commit,"files":entries.len()-1,"fingerprint":contract::working_tree_fingerprint(&keys)}))
}

use super::*;
use crate::library::files;
use std::path::Path;
#[path="../../../../ptyhost/folder.rs"] mod folder;

fn key(p:&Path)->Option<String>{
    let s=p.to_str()?;
    Some(if cfg!(windows){s.to_lowercase()}else{s.to_owned()})
}
pub(super) fn trust(root:&Path)->Option<V>{
    if root.parent().is_none()||!files::directory(root).ok()?{return None}
    let data=crate::sessions::disk::File::open("data/workspace-contexts.json").ok()?.read().ok()??;
    if data["schemaVersion"]!=1||!data["trustRevision"].is_u64(){return None}
    for ancestor in root.ancestors().filter(|a|a.parent().is_some()){
        let folded=key(ancestor)?;
        let found=data["trustedFolders"].as_array()?.iter().find(|r|r["binding"]["key"]==folded);
        if let Some(row)=found.filter(|r|ancestor==root||r["includeDescendants"]==true){
            let mut binding=row["binding"].clone();
            folder::current(&binding)?;
            binding["source"]=json!(ancestor);
            folder::current(&binding)?;
            return Some(json!([row["id"],binding["identity"],data["trustRevision"]]))
        }
    }
    None
}
pub(super) fn verify(root:&Path,path:&str)->Option<(V,String)>{
    Some((trust(root)?,digest(root,path)?))
}
pub(super) fn digest(root:&Path,path:&str)->Option<String>{
    let safe=path.replace('\\',"/");
    let lower=safe.to_ascii_lowercase();
    if path.encode_utf16().count()>260||path.chars().any(char::is_control)||
        ![".test.js",".test.mjs",".test.cjs"].iter().any(|suffix|lower.ends_with(suffix))||
        safe.split('/').any(|s|s.is_empty()||s.starts_with('.')||s.ends_with([' ','.'])||
            s.contains([':', '*','?','[',']','{','}']))||!crate::git_review::code_allowed(&safe){return None}
    let file=root.join(safe);
    if !file.starts_with(root)||!files::directory(file.parent()?).ok()?{return None}
    let bytes=files::read(&file,2_000_000).ok()??;
    Some(crate::schedule::storage::digest(&bytes))
}
pub(super) fn commit(cwd:&str)->Option<String>{
    use crate::projects::git;
    let head=git::head(cwd)?;
    if git::changes(cwd)?.0!=0||git::head(cwd)?!=head{return None}
    Some(head)
}

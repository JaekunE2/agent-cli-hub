use super::*;
// Limit status enumeration and content hashing to the selected project folder.
pub(super) fn read(dir:&str,repo:&str)->Option<V>{
    let name=Path::new(dir).strip_prefix(repo).ok()?.to_str()?.replace('\\',"/");
    if !name.is_empty()&&(!valid_file(&name)||!stats::allowed(&name)){return None}
    let path=if name.is_empty(){"."}else{&name};
    let raw=git(repo,&["status","--porcelain=v2","--branch","-z","--untracked-files=all",
        "--ignore-submodules=dirty","--",path]).ok()?;
    let mut out=changes::status::parse(&raw,true).ok()?;
    for k in ["staged","unstaged","untracked"]{
        let list=out[k].as_array()?;
        if list.len()>512{return None}
        for item in list{
            for p in ["path","from"].into_iter().filter_map(|k|item[k].as_str()){
                if !name.is_empty()&&!Path::new(p).starts_with(&name){return None}
            }
        }
    }
    let view=scope::Scope{cwd:dir.to_owned(),display:String::new(),remote:true,owner:String::new(),rev:0};
    changes::seal(repo,&view,&mut out).ok()?;
    Some(out)
}

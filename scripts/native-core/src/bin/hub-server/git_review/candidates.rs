use super::*;
use std::path::PathBuf;
type Cache=HashMap<PathBuf,Option<PathBuf>>;
fn root_of(dir:&Path,cache:&mut Cache)->Option<PathBuf>{
    if let Some(root)=cache.get(dir){return root.clone()}
    if cache.len()>600||!files::directory(dir).ok()?{return None}
    let root=match dir.join(".git").symlink_metadata(){
        Ok(m) if m.is_dir()||m.is_file()=>Some(dir.to_owned()),
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>dir.parent().and_then(|p|root_of(p,cache)),
        _=>None,
    };
    cache.insert(dir.to_owned(),root.clone());
    root
}
pub(super) fn attach(t:&V,data:&mut V)->Option<()>{
    let info=crate::history::policy::read()?;
    if info.hidden.contains(text(&t["sessionId"])){return None}
    let start=files::absolute(text(&t["cwd"])).ok()?;
    if let Ok(p)=files::absolute(text(&t["gitShellFolder"])){data["shell"]=json!(p)}
    let (names,partial)=crate::history::extras::edits::paths(t,&info,0);
    if names.is_empty(){return None}
    let mut cache=Cache::new();
    let mut edits=vec![];
    let mut repos:Vec<(PathBuf,Vec<String>)>=vec![];
    data["partial"]=json!(partial||names.len()>200);
    for name in names.iter().take(200){
        if name.starts_with(['\\','/'])&&!Path::new(name).is_absolute(){continue}
        let Ok(p)=files::absolute(start.join(name).to_str().unwrap_or(""))else{continue};
        let Some(dir)=p.parent()else{continue};
        let Some(root)=root_of(dir,&mut cache)else{continue};
        let Ok(rel)=p.strip_prefix(&root)else{continue};
        let file=rel.to_string_lossy().replace('\\',"/");
        if !valid_file(&file){continue}
        if edits.len()<5&&!edits.iter().any(|d:&PathBuf|session::same(d,dir)){edits.push(dir.to_owned())}
        if let Some((_,list))=repos.iter_mut().find(|(r,_)|session::same(r,&root)){list.push(file)}
        else{repos.push((root,vec![file]))}
    }
    if let Some(root)=root_of(&start,&mut cache){
        data["startRoot"]=json!(root);
        if !repos.iter().any(|(p,_)|session::same(p,&root)){repos.push((root,vec![]))}
    }
    data["edits"]=json!(edits);
    data["repos"]=V::Array(repos.into_iter().map(|(root,files)|json!({"root":root,"files":files})).collect());
    Some(())
}

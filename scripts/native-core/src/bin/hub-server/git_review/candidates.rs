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
fn ref_dirs(t:&V)->Vec<PathBuf>{
    let Some(data)=crate::history::policy::load("data/workspace-contexts.json")else{return vec![]};
    let Some(rows)=data["sessionFolders"].as_object()else{return vec![]};
    let term_key=format!("term:{}",text(&t["id"]));
    let generation=t.get("folderGeneration").unwrap_or(&t["startedAt"]);
    let term_row=rows.get(&term_key).filter(|r|r["termGeneration"]==*generation);
    let alias=term_row.map(|r|text(&r["alias"])).unwrap_or("");
    let agent=text(&t["agent"]);
    let sid=text(&t["sessionId"]);
    let native_key=(matches!(agent,"codex"|"agy"|"claude"|"cursor")&&!sid.is_empty())
        .then(||format!("session:{agent}:{sid}"));
    let row=if !alias.is_empty(){rows.get(alias)}
        else if let Some(k)=native_key.as_deref().and_then(|k|rows.get(k)){Some(k)}
        else{term_row};
    row.and_then(|r|r["refs"].as_array()).into_iter().flatten()
        .filter_map(|item|files::absolute(text(&item["path"])).ok())
        .collect()
}
pub(super) fn attach(t:&V,data:&mut V)->Option<()>{
    let info=crate::history::policy::read()?;
    if info.hidden.contains(text(&t["sessionId"])){return None}
    let start=files::absolute(text(&t["cwd"])).ok()?;
    let shell_dir=files::absolute(text(&t["gitShellFolder"])).ok();
    if let Some(p)=&shell_dir{data["shell"]=json!(p)}
    let (names,partial)=crate::history::extras::edits::paths(t,&info,0);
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
    let first_edit_repo=repos.first().map(|(r,_)|r.clone());
    let start_root=root_of(&start,&mut cache);
    if let Some(root)=&start_root{
        data["startRoot"]=json!(root);
        if !repos.iter().any(|(p,_)|session::same(p,root)){repos.push((root.clone(),vec![]))}
    }
    let shell_root=shell_dir.as_deref().and_then(|p|root_of(p,&mut cache));
    if let Some(root)=&shell_root{
        if !repos.iter().any(|(p,_)|session::same(p,root)){repos.push((root.clone(),vec![]))}
    }
    let mut first_ref_repo:Option<PathBuf>=None;
    for dir in ref_dirs(t){
        if let Some(root)=root_of(&dir,&mut cache){
            if first_ref_repo.is_none(){first_ref_repo=Some(root.clone())}
            if !repos.iter().any(|(p,_)|session::same(p,&root)){repos.push((root,vec![]))}
        }
    }
    if start_root.is_none(){
        if let Some(best)=first_edit_repo.or(shell_root).or(first_ref_repo){
            data["suggested"]=json!(best);
        }
    }
    data["edits"]=json!(edits);
    data["repos"]=V::Array(repos.into_iter().map(|(root,files)|json!({"root":root,"files":files})).collect());
    Some(())
}

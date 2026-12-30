use super::*;

// Only the direct output folder belonging to this transcript can be exposed.
pub(super) fn folder(key:&str)->Option<PathBuf>{
    if !crate::history::files::valid(key){return None}
    let src=crate::history::catalog::current(key)?;
    if src.agent!="agy"||src.id!=key{return None}
    let dir=src.path.ancestors().nth(3)?;
    if !src.path.starts_with(dir.join(".system_generated/logs"))||!dir.ends_with(Path::new("brain").join(key)){return None}
    if !["antigravity","antigravity-cli","antigravity-ide"].iter().any(|env|dir==src.root.join(env).join("brain").join(key)){return None}
    files::directory(dir).ok()?.then(||dir.to_owned())
}
pub(super) fn add(key:&str,entry:&V,items:&mut Vec<V>){
    let Some(dir)=folder(key)else{return};
    let Ok(files)=fs::read_dir(dir)else{return};
    for item in files.take(160).flatten(){
        if !item.file_type().is_ok_and(|m|m.is_file()){continue}
        let Ok(p)=metadata::validate(item.path(),true)else{continue};
        let Some(raw)=p.to_str()else{continue};
        if !visible(entry,raw)||items.iter().any(|v|same(text(&v["path"]),raw)){continue}
        if let Ok(Some((_,mut info)))=metadata::inspect(&p){
            info["source"]=json!("auto");
            info["role"]=json!("assistant");
            info["main"]=linked::outputs::main_item(&info,false).into();
            items.push(info);
        }
    }
}

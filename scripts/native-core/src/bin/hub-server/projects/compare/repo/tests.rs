use super::*;
pub(crate) fn test_files(root:&Path,path:Option<&V>)->Option<V>{
    if !root.is_absolute()||root.parent().is_none()||!files::directory(root).ok()?{return None}
    if let Some(v)=path{
        verification::test_digest(root,v.as_str()?)?;
        return Some(json!({"valid":true}))
    }
    Some(json!({"files":tests(root)}))
}
fn tests(root:&Path)->Vec<String>{
    let mut tests=vec![];
    for folder in ["","test","tests"]{
        let dir=root.join(folder);
        if !files::directory(&dir).unwrap_or(false){continue}
        let Ok(list)=std::fs::read_dir(dir)else{continue};
        for entry in list.flatten().take(4096){
            let Some(name)=entry.file_name().to_str().map(str::to_owned)else{continue};
            if paths::test(&name)&&entry.file_type().is_ok_and(|t|t.is_file()){
                tests.push(if folder.is_empty(){name}else{format!("{folder}/{name}")});
                if tests.len()>=100{return tests}
            }
        }
    }
    tests.sort();
    tests
}

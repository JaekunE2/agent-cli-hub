use super::*;

pub(super) fn run(roots:&[String],value:&str,depth:u64)->Result<V>{
    let dir=if matches!(value,""|"."){PathBuf::from(&roots[0])}else{path::resolve(roots,value)?.0};
    if !files::directory(&dir).map_err(|_|INVALID)?{return Err(INVALID)}
    let mut entries=vec![];
    let mut truncated=false;
    let mut pending=vec![(dir.clone(),0)];
    let mut scanned=0;
    while let Some((folder,level))=pending.pop(){
      if !files::directory(&folder).map_err(|_|INVALID)?{return Err(INVALID)}
      for entry in std::fs::read_dir(&folder).map_err(|_|INVALID)?{
        let n=scanned;
        scanned+=1;
        if n>=1000||entries.len()>=100{truncated=true;break}
        let Ok(entry)=entry else{continue};
        let Ok(name)=entry.file_name().into_string() else{continue};
        if !path::allowed(&name){continue}
        let Some(m)=crate::history::files::plain(&entry.path())else{continue};
        if !m.is_file()&&!m.is_dir(){continue}
        let kind=if m.is_dir(){"directory"}else{"file"};
        let path=entry.path();
        if m.is_dir()&&level<depth{pending.push((path.clone(),level+1))}
        let name=path.strip_prefix(&dir).map_err(|_|INVALID)?.to_string_lossy().replace('\\',"/");
        entries.push(json!({"name":name,"kind":kind}));
      }
      if truncated{break}
    }
    entries.sort_by(|a,b|text(&a["name"]).cmp(text(&b["name"])));
    Ok(json!({"entries":entries,"truncated":truncated}))
}

use super::*;
mod meta;
pub fn vaults()->Output{
    let mut vaults=vec![];
    if let Ok(app)=std::env::var("APPDATA"){
        let base=files::absolute(&app)?.join("obsidian");
        if files::directory(&base)?{
            if let Some(bytes)=files::read(&base.join("obsidian.json"),1048576)?{
                let raw:Value=serde_json::from_slice(&bytes).map_err(|_|BAD)?;
                if let Some(v)=raw["vaults"].as_object(){
                    for item in v.values(){
                        if let Ok(path)=files::absolute(text(&item["path"])){
                            if !vaults.contains(&path)&&files::directory(&path.join(".obsidian")).unwrap_or(false){
                                vaults.push(path)
                            }
                        }
                    }
                }
            }
        }
    }
    Ok(json!({"vaults":vaults}))
}

pub(super) fn list(root:&Path,token:&str)->Output{scan(root,token,true)}
pub(super) fn scan(root:&Path,token:&str,graph:bool)->Output{
    if !files::directory(root)?||files::read(&root.join("SCHEMA.md"),1048576)?.is_none(){
        return Err("LLM 위키 폴더와 SCHEMA.md를 확인하세요.".into())
    }
    let mut pages=vec![];
    let mut ids=std::collections::HashSet::new();
    let mut entries=0;
    let mut left=32*1048576;
    for group in ["concepts","entities","comparisons","queries"]{
        let dir=root.join(group);
        if !files::directory(&dir)?{return Err(BAD.into())}
        for item in fs::read_dir(&dir).map_err(|_|BAD)?{
            entries+=1;
            let path=item.map_err(|_|BAD)?.path();
            let m=path.symlink_metadata().map_err(|_|BAD)?;
            if entries>10000||!m.is_file()||!crate::archive::file::plain(&m){return Err(BAD.into())}
            let name=path.file_name().and_then(|n|n.to_str()).ok_or(BAD)?;
            let lower=name.to_ascii_lowercase();
            if name.starts_with('.')||!name.ends_with(".md")||lower.starts_with("log")||
                matches!(lower.as_str(),"index.md"|"schema.md"){continue}
            let name=icu_normalizer::ComposingNormalizerBorrowed::new_nfc().normalize(name);
            let id=format!("{group}/{name}");
            if clean(&name,token)!=name||!ids.insert(id.clone()){return Err(BAD.into())}
            let bytes=files::read(&path,left.min(1048576))?.ok_or(BAD)?;
            left-=bytes.len();
            let (meta,body)=meta::parse(&bytes,token)?;
            pages.push(json!({"id":id,"meta":meta,"text":body,"mtime":scan::mtime(&m)}))
        }
    }
    if !graph{return Ok(Value::Array(pages))}
    let idx=files::read(&root.join("index.md"),left.min(1048576))?
        .map(|bytes|meta::parse(&bytes,token).map(|v|v.1)).transpose()?;
    let mut out=links::inspect(&mut pages,idx.as_deref());
    if out["truncated"]==true{return Err("위키 참조 한도를 초과했습니다.".into())}
    out["pages"]=Value::Array(pages);
    out["skipped"]=json!(0);
    Ok(out)
}

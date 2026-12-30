use super::*;
mod scan;
pub(in crate::llm::agent) fn run(root:&Path,name:&str,b:&V)->Result<V>{
    let query=text(&b["query"]).trim();
    if matches!(name,"search"|"find")&&(query.is_empty()||query.len()>200){return Err(BAD.into())}
    let query=query.to_lowercase();
    let pattern=b["pattern"].as_str().or_else(||b["glob"].as_str()).unwrap_or("**");
    let glob=matcher::matcher(pattern)?;
    let count=b["max_results"].as_u64().unwrap_or(50);
    let depth=b["depth"].as_u64().unwrap_or(6);
    if !(1..=100).contains(&count)||!(1..=8).contains(&depth){return Err(BAD.into())}
    let dir=paths::resolve(root,b["directory"].as_str().unwrap_or_else(||text(&b["path"])))?;
    store::directory(&dir)?;
    let mut pending=vec![(dir,0)];
    let mut left=2000usize;
    let mut budget=6*1024*1024;
    let mut out=vec![];
    while let Some((dir,level))=pending.pop(){
        for e in fs::read_dir(&dir).map_err(|_|BAD)?.flatten(){
            if left==0||out.len()>=count as usize||budget==0{return Ok(json!({"results":out,"truncated":true}))}
            left-=1;
            if !paths::allowed(&e.file_name().to_string_lossy()){continue}
            let path=e.path();
            let rel=path.strip_prefix(root).map_err(|_|BAD)?.to_string_lossy().replace('\\',"/");
            let Ok(kind)=e.file_type()else{continue};
            if kind.is_dir(){
                if store::directory(&path).is_err(){continue}
                if level+1<depth{pending.push((path.clone(),level+1))}
             }else if !kind.is_file()||(name!="search"&&!store::safe_file(&path)){continue}
            if !glob.is_match(&rel){continue}
            match name{
                "find" if !rel.to_lowercase().contains(&query)=>continue,
                "search" if kind.is_file()=>scan::find(&path,&rel,&query,&mut budget,&mut out,count as usize),
                "search"=>continue,
                _=>out.push(json!({"path":rel,"directory":kind.is_dir()}))
            }
        }
    }
    Ok(json!({"results":out,"truncated":false}))
}

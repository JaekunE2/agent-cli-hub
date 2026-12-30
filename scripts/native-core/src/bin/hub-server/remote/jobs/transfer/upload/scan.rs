use super::*;
pub(super) type Item=(PathBuf,String,u64,u64);
fn walk(root:&Path,path:&Path,prefix:&str,exclude:&[V],out:&mut Vec<Item>,depth:u8)->Result<()>{
    if depth>40||!files::directory(path).unwrap_or(false){return Err(REJECT)}
    for entry in fs::read_dir(path).map_err(|_|REJECT)?{
        let p=entry.map_err(|_|REJECT)?.path();
        let rel=p.strip_prefix(root).map_err(|_|REJECT)?.to_str().ok_or(REJECT)?.replace('\\',"/");
        let key=format!("{prefix}{rel}");
        if !name(&key)||exclude.iter().any(|v|text(v)==rel||text(v)==key)||
            key.split('/').any(|s|matches!(s,"node_modules"|"__pycache__"|".venv"|"venv"|"target"|
            ".ipynb_checkpoints"|".pytest_cache"|".mypy_cache"|"wandb"|".cache"|"checkpoints")){continue}
        let Some(meta)=plain(&p)else{continue};
        if meta.is_dir(){walk(root,&p,prefix,exclude,out,depth+1)?;continue}
        if !meta.is_file()||out.len()>=100000{return Err(REJECT)}
        let modified=meta.modified().ok().and_then(|m|m.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0,|v|v.as_secs());
        out.push((p,key,meta.len(),modified))
    }
    Ok(())
}
pub(crate) fn collect(plan:&V)->Result<Vec<Item>>{
    let mut out=vec![];
    let mut skip=rows(&plan["dirs"]).to_vec();skip.extend_from_slice(rows(&plan["exclude"]));
    for src in rows(&plan["sources"]){
        let dir=folder(text(&src["path"]))?;
        walk(&dir,&dir,text(&src["prefix"]),&skip,&mut out,0)?;
    }
    Ok(out)
}

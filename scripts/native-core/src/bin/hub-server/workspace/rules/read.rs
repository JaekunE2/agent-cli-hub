use super::*;
fn one(root:&Path,dir:&V,rel:&str)->Option<V>{
    let p=root.join(rel);
    let m=crate::history::files::plain(&p)?;
    let bytes=files::read(&p,MAX).ok()??;
    let content=std::str::from_utf8(&bytes).ok()?;
    let stamp=digest(&bytes);
    remember(format!("{}:{rel}",dir["identity"]),stamp.clone());
    let ms=m.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis();
    Some(json!({"path":rel,"size":bytes.len(),"mtimeMs":ms,"exists":true,"content":content,"revision":stamp}))
}
pub(super) fn all(root:&Path,dir:&V)->Result<V>{
    let mut rows=ALLOWED.iter().filter_map(|rel|one(root,dir,rel)).collect::<Vec<_>>();
    let mut size=rows.iter().filter_map(|v|v["size"].as_u64()).sum::<u64>();
    let cursor=root.join(".cursor/rules");
    if files::directory(&cursor)==Ok(true){
        for entry in fs::read_dir(cursor).map_err(|_|IO)?.take(4097){
            let name=entry.map_err(|_|IO)?.file_name();
            let Some(name)=name.to_str()else{continue};
            let rel=format!(".cursor/rules/{name}");
            if !valid(&rel){continue}
            if let Some(v)=one(root,dir,&rel){
                size+=v["size"].as_u64().unwrap_or(0);
                if size>8*1024*1024||rows.len()>=512{return Err("RULE_TOO_LARGE")}
                rows.push(v)
            }
        }
    }
    folder::current(dir).ok_or(CHANGED)?;
    Ok(json!({"ok":true,"cwd":root,"available":ALLOWED,"files":rows}))
}

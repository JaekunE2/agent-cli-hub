use super::*;
fn scan(path:&FsPath)->Result<Vec<std::fs::DirEntry>>{
    if !paths::exists(path)?{return Ok(vec![])}
    let mut out=vec![];
    for entry in std::fs::read_dir(path).map_err(|_|IO)?{
        if out.len()>=8000{return Err(LIMIT)}
        out.push(entry.map_err(|_|IO)?);
    }
    Ok(out)
}
pub(super) fn days()->Result<BTreeSet<String>>{
    Ok(scan(&paths::local()?)?.iter().filter_map(|e|{
        let d=paths::date(&e.file_name().to_string_lossy()).ok()?;
        paths::exists(&e.path()).ok()?.then_some(d)
    }).collect())
}
pub(super) fn list(day:&str)->Result<Vec<V>>{
    let mut rows=vec![];
    for e in scan(&paths::local()?.join(day))?{
        let Some(meta)=crate::history::files::plain(&e.path()).filter(|m|m.is_file())else{continue};
        let Some(name)=e.file_name().to_str().map(str::to_owned)else{continue};
        let time=meta.modified().ok().and_then(|t|t.duration_since(std::time::UNIX_EPOCH).ok()).map(|s|s.as_millis());
        rows.push(json!({"name":name,"size":meta.len(),"mtime":time}))
    }
    Ok(rows)
}
pub(super) fn prepare(day:&str,mut items:Vec<V>)->Result<Vec<V>>{
    let dir=paths::dir("transcripts")?.join(day);
    if paths::exists(&dir)?{
        for e in &mut items{
            let name=text(&e["name"]);
            let stem=name.rsplit_once('.').ok_or(BAD)?.0;
            let found=[format!("{name}.txt"),format!("{stem}.txt")].into_iter()
                .find(|s|crate::history::files::plain(&dir.join(s)).is_some_and(|m|m.is_file()));
            e["transcript"]=json!(found)
        }
    }
    items.sort_by_cached_key(|e|{
        let time=text(&e["meta"]["time"]);
        if time.is_empty(){text(&e["name"]).to_owned()}else{time.to_owned()}
    });
    Ok(items)
}

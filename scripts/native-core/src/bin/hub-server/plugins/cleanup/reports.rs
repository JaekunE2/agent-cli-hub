use super::*;
pub(super) fn name(v:&V)->V{
    json!(FsPath::new(text(v)).file_name().and_then(|v|v.to_str()))
}

pub(super) fn folder()->Result<PathBuf>{
    let cwd=std::env::current_dir().map_err(|_|IO)?;
    let dir=cwd.join(REPORTS);
    for part in ["data","data/plugins",DIR,REPORTS]{files::ensure(&cwd.join(part)).map_err(|_|IO)?}
    Ok(dir)
}
pub(super) fn file(value:&str,ext:&str)->Result<PathBuf>{
    if value.is_empty()||value.len()>250||!value.ends_with(ext)||
        !value.chars().all(|c|c.is_ascii_alphanumeric()||"-._".contains(c)){return Err(BAD)}
    Ok(folder()?.join(value))
}
pub(super) async fn show(headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !crate::sessions::local(&headers){return reply(Err(DENIED))}
    reply(task(move||{
        let _=options::settings()?;
        let name=q.get("name").ok_or(BAD)?;
        let contents=files::read(&file(name,".md")?,4*1024*1024).map_err(|_|IO)?.ok_or(UNKNOWN)?;
        Ok(json!({"name":name,"text":String::from_utf8(contents).map_err(|_|IO)?}))
    }).await)
}
pub(super) fn top(last:&V)->V{
    let Ok(path)=file(text(&name(&last["report"])),".json")else{return json!([])};
    let Ok(Some(V::Array(mut items)))=File::open(path).and_then(|f|f.read())else{return json!([])};
    items.sort_unstable_by_key(|row|std::cmp::Reverse(row["size"].as_u64().unwrap_or(0)));
    items.truncate(100);
    V::Array(items)
}
pub(super) fn write(value:&str,kind:&str)->Result<PathBuf>{
    let id=crate::schedule_write::new_uuid().map_err(|_|IO)?;
    let path=file(&format!("{kind}-{id}.md"),".md")?;
    files::create(&path,value.as_bytes()).map_err(|_|IO)?;
    Ok(path)
}

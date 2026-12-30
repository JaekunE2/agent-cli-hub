use super::*;
fn path(root:&Path,id:&str)->PathBuf{
    root.join(".hub-history").join(digest(id.as_bytes()))
}
pub fn list(root:&Path,b:&Value,token:&str)->Output{
    let id=text(&b["id"]);
    if !files::directory(root)?||!scan::collect(root,token)?.pages.iter().any(|p|p["id"]==id){
        return Err(REFRESH.into())
    }
    let dir=path(root,id);
    if !files::directory(dir.parent().ok_or(BAD)?)?||!files::directory(&dir)?{
        return Ok(json!({"versions":[]}))
    }
    let pattern=regex::Regex::new(r"^[0-9]{13}-[a-f0-9]{64}\.md$").unwrap();
    let mut versions=vec![];
    for item in fs::read_dir(&dir).map_err(|_|BAD)?{
        let name=item.map_err(|_|BAD)?.file_name().to_string_lossy().into_owned();
        if pattern.is_match(&name){versions.push(name)}
    }
    versions.sort_unstable_by(|a,b|b.cmp(a));
    versions.truncate(30);
    let version=text(&b["version"]);
    if version.is_empty(){return Ok(json!({"versions":versions}))}
    if !versions.iter().any(|v|v==version){return Err("버전을 찾을 수 없습니다.".into())}
    let bytes=files::read(&dir.join(version),65536)?.ok_or(BAD)?;
    if digest(&bytes)!=version[14..78]{return Err(BAD.into())}
    Ok(json!({"text":clean(std::str::from_utf8(&bytes).map_err(|_|BAD)?,token)}))
}
pub fn replace(root:&Path,id:&str,body:&str,rev:&Value,total:usize)->Result<(),String>{
    let path=path(root,id);
    let file=root.join(id);
    if !files::directory(file.parent().ok_or(BAD)?)?{return Err(REFRESH.into())}
    let old=files::read(&file,65536)?.ok_or(REFRESH)?;
    let hash=digest(&old);
    if text(rev)!=hash{return Err(REFRESH.into())}
    if total.saturating_sub(old.len())+body.len()>scan::LIMIT{return Err("공용 문서 합계 16MiB를 초과합니다.".into())}
    files::ensure(path.parent().ok_or(BAD)?)?;
    files::ensure(&path)?;
    let name=format!("{}-{hash}.md",crate::usage::millis());
    files::create(&path.join(name),&old)?;
    files::edit(&file,body.as_bytes(),&old)
}

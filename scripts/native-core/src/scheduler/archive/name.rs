use super::*;
pub fn key(b:&V)->String{
    digest(text(&b["registration"]).as_bytes())[..32].to_owned()
}
pub fn filename(dir:&Path,b:&V,r:&V)->Option<PathBuf>{
    if !file::directory(dir){return None}
    let at=r["archive"]["at"].as_i64()?;
    if !(1000000000000..10000000000000).contains(&at){return None}
    let ext=Path::new(r["path"].as_str()?).extension().and_then(|s|s.to_str())
        .filter(|s|!s.is_empty()&&s.len()<=16&&s.bytes().all(|b|b.is_ascii_alphanumeric()))
        .unwrap_or("bin").to_ascii_lowercase();
    // The legacy name hashes a JSON tuple including JS's exact decimal timestamp.
    let prefix=b["prefix"].as_str()?.strip_suffix(']')?;
    let input=format!("{prefix},{}]",r["archive"]["digest"]);
    Some(dir.join(format!("{}-{at}-{}.{ext}",key(b),digest(input.as_bytes()))))
}
pub fn lookup(dir:&Path,b:&V,now:i64)->Option<V>{
    let r=&b["ref"];
    let until=r["archive"]["at"].as_i64()?.checked_add(LIFE)?;
    if until<=now{return Some(json!({"status":"expired"}))}
    let path=filename(dir,b,r)?;
    if !path.try_exists().ok()?{return Some(json!({"status":"evicted"}))}
    file::open(&path,r["size"].as_u64()?)?;
    Some(json!({"file":path,"status":"archived","expiresAt":iso(until).ok()?}))
}


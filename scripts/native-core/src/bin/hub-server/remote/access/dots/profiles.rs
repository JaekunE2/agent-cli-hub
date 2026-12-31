use super::*;
mod discover;
mod write;
pub(super) use write::change;
pub(super) use discover::accounts;
pub(super) const STORE:&str="dots-profiles.json";
pub(super) fn user()->Result<PathBuf>{
    #[cfg(test)]
    let p=super::base()?.join("user");
    #[cfg(not(test))]
    let p=PathBuf::from(env::var_os("USERPROFILE").or_else(||env::var_os("HOME")).ok_or(IO)?);
    if !p.is_absolute()||!files::directory(&p).unwrap_or(false){return Err(IO)}
    Ok(p)
}
pub(super) fn bin(name:&str)->Result<PathBuf>{
    Ok(user()?.join(".local/bin").join(format!("{name}{}",env::consts::EXE_SUFFIX)))
}
pub(super) fn clean(path:&Path)->bool{
    path.parent().is_some_and(|dir|files::directory(dir).unwrap_or(false))&&trusted(path)
}
pub(super) fn saved(f:&File)->Result<V>{
    let v=f.read()?.unwrap_or_else(||json!({"profiles":[],"defaultProfileId":""}));
    v["profiles"].is_array().then_some(v).ok_or(IO)
}
pub(super) fn checked(home:&str)->Result<PathBuf>{
    let p=files::absolute(home).map_err(|_|INVALID)?;
    if p.parent().is_none()||p.to_str()!=Some(home)||home.contains(['"', '\'']){return Err(INVALID)}
    files::directory(&p).map_err(|_|INVALID)?;
    Ok(p)
}
pub(super) fn choose(b:&V)->Result<V>{
    let list=accounts()?;
    let home=text(&b["codexHome"]);
    let a=list.into_iter().find(|a|if home.is_empty(){a["isDefault"]==true}else{a["codexHome"]==home}).ok_or(LOGIN)?;
    if a["hasAuth"]!=true{return Err(LOGIN)}
    Ok(a)
}
pub(super) fn code(v:&str)->bool{!v.is_empty()&&v.len()<=80&&v.bytes().all(|b|b.is_ascii_alphanumeric()||b"_-:.".contains(&b))}
pub(super) fn dot_id(v:&str)->bool{
    !v.is_empty()&&v.len()<=256&&!v.starts_with('-')&&
        v.bytes().all(|b|b.is_ascii_alphanumeric()||b"_-:.~".contains(&b))
}
pub(super) fn mcp_name(v:&str)->bool{
    code(v)&&v.len()<=32&&!v.contains([':', '.'])
}

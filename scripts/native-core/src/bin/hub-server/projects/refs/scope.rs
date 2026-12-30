use super::*;
pub(super) fn name(value:&V)->Result<&str>{
    let name=s(value);
    let base=name.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
    if name.is_empty()||name.encode_utf16().count()>120||name.starts_with('.')||name.trim()!=name||name.ends_with('.')||
        name.contains(['<','>',':','"','/','\\','|','?','*'])||name.chars().any(char::is_control)||
        matches!(&*base,"CON"|"NUL"|"PRN"|"AUX"|"CONIN$"|"CONOUT$")||
        (base.starts_with("COM")||base.starts_with("LPT"))&&base.len()==4&&base.as_bytes()[3].is_ascii_digit(){
        return Err(bad())
    }
    Ok(name)
}
pub(super) fn dir(p:&V,b:&V,create:bool)->Result<PathBuf>{
    let id=name(&p["id"])?;
    if !id.bytes().all(|c|c.is_ascii_alphanumeric()||b"_-".contains(&c))||b["projectId"]!=id{return Err(bad())}
    let mut parts=vec!["data","project-refs",id];
    let v=match b.get("version"){Some(x)=>x.as_str().ok_or_else(bad)?,None=>""};
    if !v.is_empty(){
        if v.len()>32||v.split('.').count()!=3||v.split('.').any(|n|n.is_empty()||!n.bytes().all(|c|c.is_ascii_digit()))||
            !rows(&p["versions"]).iter().any(|r|r["number"]==v){return Err(bad())}
        parts.extend(["versions",v]);
    }
    let mut dir=std::env::current_dir().map_err(|_|failure())?;
    for part in parts{
        dir.push(part);
        if create{files::ensure(&dir).map_err(|_|failure())?}
    }
    if !files::directory(&dir).map_err(|_|failure())?{return Err(bad())}
    Ok(dir)
}
pub(super) fn public(n:&str,token:&str)->bool{
    let mut body=json!(n);
    !crate::library::remote::redact(&mut body,token)&&crate::git_review::code_allowed(n)&&
        !n.to_ascii_lowercase().split('.').any(|x|matches!(x,"credentials"|"private_key"|"secret"|"secrets"|"password"|"token"))
}

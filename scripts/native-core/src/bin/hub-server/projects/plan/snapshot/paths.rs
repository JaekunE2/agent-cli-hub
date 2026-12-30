use super::*;
pub(super) fn number(s:&str)->Result<[u32;3]>{
    let mut out=[0;3];
    let mut parts=s.split('.');
    for n in &mut out{
        let v=parts.next().ok_or_else(invalid)?;
        if v.is_empty()||v.len()>9||v.len()>1&&v.starts_with('0')||!v.bytes().all(|b|b.is_ascii_digit()){
            return Err(invalid())
        }
        *n=v.parse().map_err(|_|invalid())?
    }
    if parts.next().is_some(){return Err(invalid())}
    Ok(out)
}
pub(in crate::projects) fn root()->Result<PathBuf>{
    let cfg=crate::sessions::disk::File::open("config.json").and_then(|f|f.read()).map_err(|_|stale())?.unwrap_or_default();
    let dir=std::env::current_dir().map_err(|_|stale())?;
    let custom=text(&cfg["versionStorageDir"]);
    if custom.is_empty(){
        Ok(dir.parent().and_then(|p|p.parent()).ok_or_else(stale)?.join("agent-cli-hub-versions"))
    }else{files::absolute(custom).map_err(|_|stale())}
}
pub(super) fn key(k:&str)->bool{
    k.len()==36&&k.bytes().all(|c|c==b'-'||c.is_ascii_hexdigit())
}
pub(super) fn make(root:&Path,id:&str,num:&str,kind:&str,source:&Path)->Result<tempfile::TempDir>{
    let uuid=crate::schedule_write::new_uuid().map_err(|_|io())?;
    prepare(root,id,num,kind,source,&uuid)
}
pub(super) fn prepare(root:&Path,id:&str,num:&str,kind:&str,source:&Path,name:&str)->Result<tempfile::TempDir>{
    if id.is_empty()||id.len()>80||!id.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'_'|b'-'))||
        !key(num)&&number(num).is_err()||!key(name)&&!matches!(name,"start"|"finish"){return Err(invalid())}
    let target=root.join(kind).join(id).join(num);
    let lower=|p:&Path|PathBuf::from(p.to_string_lossy().to_lowercase());
    if lower(&target).starts_with(lower(source)){return Err(invalid())}
    for part in target.ancestors().collect::<Vec<_>>().into_iter().rev(){
        if !files::directory(part).map_err(|_|io())?{files::ensure(part).map_err(|_|io())?}
    }
    let stage=tempfile::Builder::new().prefix(name).rand_bytes(0).tempdir_in(&target).map_err(|_|io())?;
    if stage.path()!=target.join(name)||stage.path().canonicalize().map_err(|_|io())?
        .starts_with(source.canonicalize().map_err(|_|io())?){return Err(invalid())}
    Ok(stage)
}

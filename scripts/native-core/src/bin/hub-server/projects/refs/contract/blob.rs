use super::*;
pub(super) fn read(cwd:&str,sha:&str,file:&str,token:&str)->Result<String>{
    let obj=git(cwd,&["ls-tree","-z",sha,"--",file]).ok_or_else(stale)?;
    let (fields,name)=obj.strip_suffix('\0').and_then(|s|s.split_once('\t')).ok_or_else(stale)?;
    let (mode,id)=fields.split_once(" blob ").ok_or_else(stale)?;
    if name!=file||!matches!(mode,"100644"|"100755")||!matches!(id.len(),40|64)||!id.bytes().all(|b|b.is_ascii_hexdigit()){
        return Err(stale())
    }
    let size=git(cwd,&["cat-file","-s",id]).and_then(|n|n.trim().parse::<usize>().ok()).ok_or_else(stale)?;
    if size==0||size>256*1024{return Err(bad())}
    let data=git(cwd,&["cat-file","blob",id]).ok_or_else(stale)?;
    if data.len()!=size||data.contains('\0')||crate::library::remote::redact(&mut json!(data),token){return Err(denied())}
    Ok(data)
}

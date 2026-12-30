use super::*;
use std::io::Write;
pub(super) fn clean(path:&Path,id:&str)->Result<()>{
    if !path.try_exists().map_err(|_|IO)?{return Ok(())}
    let m=files::plain(path).ok_or(IO)?;
    let body=crate::library::files::read(path,32*1024*1024).map_err(|_|IO)?.ok_or(IO)?;
    let mut tmp=tempfile::NamedTempFile::new_in(path.parent().ok_or(IO)?).map_err(|_|IO)?;
    let mut changed=false;
    for line in body.split_inclusive(|b|*b==b'\n'){
        let value=serde_json::from_slice::<V>(line);
        if value.is_ok_and(|v|v["id"]==id||v["thread_id"]==id){
            changed=true;
        }else{tmp.write_all(line).map_err(|_|IO)?}
    }
    if changed{
        tmp.as_file().sync_all().map_err(|_|IO)?;
        let current=files::plain(path).ok_or(IO)?;
        if current.len()!=m.len()||m.modified().ok()!=current.modified().ok()||
            current.created().ok()!=m.created().ok(){return Err(CONFLICT)}
        tmp.persist(path).map_err(|_|IO)?;
    }
    Ok(())
}

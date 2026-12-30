use super::*;
use std::collections::HashSet;
pub(crate) fn retrieve(s:&V,plan:&V)->Result<()>{
    let dest=folder(text(&plan["dest"]))?;
    let input=rpc::fetch(s,plan)?;
    unpack(&dest,input,rows(&plan["dirs"]))
}
pub(super) fn unpack(dest:&Path,input:fs::File,dirs:&[V])->Result<()>{
    let mut zip=zip::ZipArchive::new(input).map_err(|_|REJECT)?;
    if !(1..=100000).contains(&zip.len())||zip.has_duplicate_names()||zip.has_overlapping_entries().unwrap_or(true){return Err(REJECT)}
    let mut seen=HashSet::new();
    let mut staged=Vec::new();
    let mut remain=LIMIT;
    for i in 0..zip.len(){
        let opts=zip::ZipReadOptions::default().enforce_header_consistency(true);
        let e=zip.by_index_with_options(i,opts).map_err(|_|REJECT)?;
        let n=e.name().map_err(|_|REJECT)?.to_string();
        let kind=e.unix_mode().unwrap_or(0)&0o170000;
        let size=e.size();
        if size>remain||!name(&n)||e.is_symlink()||!matches!(kind,0|0o100000)||
            !seen.insert(n.to_lowercase())||!dirs.iter().any(|d|n==text(d)||n.starts_with(&format!("{}/",text(d)))){return Err(REJECT)}
        remain-=size;
        let mut parent=dest.to_owned();
        for part in Path::new(&n).parent().ok_or(REJECT)?{
            parent.push(part);files::ensure(&parent).map_err(|_|REJECT)?;
        }
        let target=dest.join(&n);
        if target.symlink_metadata().is_ok(){return Err(REJECT)}
        let mut f=tempfile::NamedTempFile::new_in(&parent).map_err(|_|IO)?;
        if io::copy(&mut e.take(size+1),&mut f).ok()!=Some(size){return Err(REJECT)}
        staged.push((f,target));
    }
    for (f,target) in staged{
        if !files::directory(target.parent().ok_or(REJECT)?).unwrap_or(false){return Err(REJECT)}
        f.persist_noclobber(target).map_err(|_|REJECT)?;
    }
    Ok(())
}

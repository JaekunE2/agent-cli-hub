use super::*;

// Publish only new files. A live Hub can create a destination after preview.
pub(super) fn apply(target:&Path,items:Vec<(PathBuf,Vec<u8>)>)->Result<(),Error>{
    check(target)?;
    if plain(&target.join(".import-pending"))?.is_some(){return Err(Error::Used)}
    // Only the vault scanner can create a vault/ entry, beside the hub directory.
    let parent=target.parent().ok_or(Error::Invalid)?;
    let mut stage=vec![];
    for (rel,data) in items{
        let target=if rel.starts_with("vault"){parent}else{target};
        plan::parents(target,&rel,true)?;
        let dest=target.join(&rel);
        if plain(&dest)?.is_some(){return Err(Error::Used)}
        let mut tmp=tempfile::NamedTempFile::new_in(dest.parent().ok_or(Error::Invalid)?)?;
        tmp.write_all(&data)?;
        tmp.as_file().sync_all()?;
        stage.push((tmp,target,rel,crate::commit::file::digest(&data)));
    }
    for (index,(tmp,target,rel,_)) in stage.iter().enumerate(){
        let publish=||{
            plan::parents(target,rel,false)?;
            fs::hard_link(tmp.path(),target.join(rel)).map_err(|_|Error::Used)
        };
        if let Err(error)=publish(){
            for (src,target,old,digest) in stage[..index].iter().rev(){
                let path=target.join(old);
                if plan::parents(target,old,false).is_ok()&&crate::commit::file::same(src.path(),&path)&&
                    crate::commit::file::matches(&path,digest).unwrap_or(false){
                    let _=fs::remove_file(path);
                }
            }
            return Err(error)
        }
    }
    Ok(())
}

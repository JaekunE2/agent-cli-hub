use super::*;
fn names(dir:&Path)->Result<Vec<String>,String>{
    fs::read_dir(dir).map_err(|_|BAD)?.map(|e|e.map(|e|e.file_name().to_string_lossy().into_owned()).map_err(|_|BAD.into())).collect()
}
pub(super) fn copy(src:&Path,dest:&Path,key:&str)->Result<usize,String>{
    let project=regex::Regex::new(r"^[\p{L}\p{N}_-]+-[0-9a-f]{16}$").unwrap();
    let flag=regex::Regex::new(r"^\.(auto-on|session-[0-9a-f]{16}|context-[0-9a-f]{16}\.json|memory-uses\.json|daily-on|daily-\d{4}-\d\d-\d\d\.json)$").unwrap();
    let mut pending=vec![];
    let mut count=0;
    let folders=if key=="default"{names(src)?}else{vec![key.into()]};
    for dir in folders.iter().filter(|s|project.is_match(s)){
        let from=src.join(dir);
        let to=dest.join(dir);
        if !files::directory(&from)?{continue}
        let ids=names(&from)?;
        if files::directory(&to)?&&names(&to)?.iter().any(|n|flag.is_match(n)&&!ids.contains(n)){
            return Err(BAD.into())
        }
        for id in ids{
            let note=notes::ID.is_match(&id);
            if !note&&!flag.is_match(&id){continue}
            let a=from.join(&id);
            let b=to.join(&id);
            let original=files::read(&a,65536)?.ok_or(BAD)?;
            if let Some(bytes)=files::read(&b,65536)?{
                if bytes!=original{return Err(BAD.into())}
            }else{pending.push((a,b,digest(&original)))}
            if note{count+=1}
        }
    }
    files::ensure(dest)?;
    for (from,to,hash) in pending{
        files::ensure(to.parent().ok_or(BAD)?)?;
        let bytes=files::read(&from,65536)?.ok_or(BAD)?;
        if digest(&bytes)!=hash{return Err(BAD.into())}
        files::create(&to,&bytes)?;
        if files::read(&to,65536)?.as_ref()!=Some(&bytes){return Err(BAD.into())}
    }
    Ok(count)
}

use super::*;
pub struct Snapshot{
    pub hash:String,pub files:Vec<(PathBuf,Option<Vec<u8>>)>,
}
fn entries(p:&Path)->R<Vec<PathBuf>>{
    if !files::directory(p).map_err(|_|LARGE)?{return Err(MISS)}
    let mut list=vec![];
    for entry in fs::read_dir(p).map_err(|_|IO)?{
        let f=entry.map_err(|_|IO)?;
        if matches!(f.file_name().to_str(),Some(".git"|"node_modules"|".venv")){continue}
        if list.len()>=600{return Err(LARGE)}
        list.push(f.path());
    }
    list.sort();
    Ok(list)
}
pub fn targets(dir:&Path,id:&Path,remaining:&mut usize,out:&mut Vec<PathBuf>)->R<()>{
    *remaining=remaining.checked_sub(1).ok_or(LARGE)?;
    let p=dir.join(id);
    if crate::settings::check(&p.join("SKILL.md"),false).unwrap_or(false){out.push(id.to_owned());return Ok(())}
    if id.components().count()>=7{return Ok(())}
    for path in entries(&p)?{
        if files::directory(&path).unwrap_or(false){
            targets(dir,path.strip_prefix(dir).map_err(|_|IO)?,remaining,out)?
        }
    }
    Ok(())
}
pub fn get(src:&Path,new:bool)->R<Snapshot>{
    let mut hash=Sha256::new();
    let mut out=vec![];
    let mut left=16*1024*1024;
    let mut stack=if files::directory(src).map_err(|_|LARGE)?{vec![entries(src)?.into_iter()]}
        else if new{vec![]}else{return Err(MISS)};
    while let Some(dir)=stack.last_mut(){
        let Some(p)=dir.next() else{stack.pop();continue};
        if out.len()>=600{return Err(LARGE)}
        let rel=p.strip_prefix(src).map_err(|_|IO)?.to_owned();
        let data=if files::directory(&p).unwrap_or(false){
            stack.push(entries(&p)?.into_iter());
            None
        }else{
            let body=files::read(&p,left).map_err(|_|LARGE)?.ok_or(MISS)?;
            left-=body.len();
            Some(body)
        };
        hash.update(json!([rel,data.as_ref().map(Vec::len)]).to_string().as_bytes());
        if let Some(b)=data.as_deref(){hash.update(b)}
        out.push((rel,data));
    }
    Ok(Snapshot{hash:crate::hex(&hash.finalize()),files:out})
}

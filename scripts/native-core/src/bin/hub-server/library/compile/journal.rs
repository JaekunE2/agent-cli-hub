use super::*;
const MAX:usize=1<<20;
pub(in crate::library) fn recover(path:&Path,root:&Path)->Result<(),String>{
    let rows=files::read(path,MAX)?.ok_or(BAD)?;
    let saved:Vec<Value>=serde_json::from_slice(&rows).map_err(|_|BAD)?;
    if saved.len()>6{return Err(BAD.into())}
    for row in saved.iter().rev(){
        let id=text(&row["id"]);
        if !section::allowed(id){return Err(INVALID.into())}
        let file=root.join(id);
        if !files::directory(file.parent().ok_or(BAD)?)?{continue}
        let Some(now)=files::read(&file,65536)?else{continue};
        if digest(&now)!=row["after"]{continue}
        if row.get("old")==Some(&Value::Null){
            fs::remove_file(file).map_err(|_|BAD)?;
        }else{
            let before=STANDARD.decode(row["old"].as_str().ok_or(BAD)?).map_err(|_|BAD)?;
            if before.len()>65536{return Err(BAD.into())}
            files::edit(&file,&before,&now)?;
        }
    }
    if files::read(path,MAX)?.as_ref()!=Some(&rows){return Err(REFRESH.into())}
    fs::remove_file(path).map_err(|_|BAD.into())
}
pub(super) fn commit(c:&Config,changes:&[Change])->Result<(),String>{
    files::ensure(&c.data)?;
    let path=c.data.join(format!("wiki-pending-{}.json",c.binding));
    let rows=changes.iter().map(|r|json!({"id":r.id,"after":digest(r.body.as_bytes()),
        "old":r.old.as_ref().map(|v|STANDARD.encode(v))})).collect::<Vec<_>>();
    let bytes=serde_json::to_vec(&rows).map_err(|_|BAD)?;
    files::create(&path,&bytes)?;
    for row in changes{
        let result=if let Some(old)=&row.old{
            history::replace(&c.root,&row.id,&row.body,&json!(digest(old)),0)
        }else{files::create(&c.root.join(&row.id),row.body.as_bytes())};
        if let Err(error)=result{
            recover(&path,&c.root)?;
            return Err(error)
        }
    }
    if files::read(&path,MAX)?.as_ref()!=Some(&bytes){return Err(REFRESH.into())}
    fs::remove_file(path).map_err(|_|BAD.into())
}

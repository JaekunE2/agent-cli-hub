use super::*;
use crate::sessions::disk::File;
fn open()->Result<(File,V)>{
    let f=File::open("data/git-checkpoints.json")?;
    let state=f.read()?.unwrap_or_else(||json!({"repos":{}}));
    if !state["repos"].as_object().is_some_and(|m|m.values().all(V::is_array)){return Err(FAILED)}
    Ok((f,state))
}
fn key(d:&str)->String{d.to_lowercase()}
pub(super) fn list(d:&str)->Result<Vec<V>>{
    Ok(rows(&open()?.1["repos"],&key(d)).to_vec())
}
fn forget(d:&str,v:&V){
    let id=text(&v["id"]);
    let r=text(&v["ref"]);
    let sha=text(&v["commitSha"]);
    if r==format!("refs/hub-checkpoints/{id}")&&oid(sha)&&!id.is_empty()&&id.bytes().all(|c|c.is_ascii_hexdigit()||c==b'-'){
        let _=git(d,&["-c","core.hooksPath=/dev/null","update-ref","-d",r,sha]);
    }
}
pub(super) fn save(d:&str,record:&V)->Result<()>{
    let (file,mut data)=open()?;
    let dir=key(d);
    let mut list=rows(&data["repos"],&dir).to_vec();
    list.insert(0,record.clone());
    let mut retired=vec![];
    let mut totals=[0,0];
    list.retain(|row|{
        let count=&mut totals[usize::from(row["source"]=="turn")];
        *count+=1;
        if *count<=30{return true}
        retired.push(row.clone());false
    });
    data["repos"][dir]=V::Array(list);
    git(d,&["-c","core.hooksPath=/dev/null","update-ref",text(&record["ref"]),text(&record["commitSha"]),""])?;
    if let Err(e)=file.save(&data){forget(d,record);return Err(e)}
    for prev in retired{forget(d,&prev)}
    Ok(())
}
pub(super) fn tree(d:&str,id:&V)->Result<String>{
    let item=list(d)?.into_iter().find(|r|r["id"]==*id&&id.is_string()).ok_or(STALE)?;
    let hash=text(&item["treeSha"]);
    let key=text(id);
    if !oid(hash)||key.is_empty()||!key.bytes().all(|c|c.is_ascii_hexdigit()||c==b'-'){return Err(STALE)}
    let reference=format!("refs/hub-checkpoints/{key}");
    if item["ref"]!=reference||git(d,&["rev-parse","--verify",&format!("{reference}^{{tree}}")])?.trim()!=hash{return Err(STALE)}
    Ok(hash.into())
}

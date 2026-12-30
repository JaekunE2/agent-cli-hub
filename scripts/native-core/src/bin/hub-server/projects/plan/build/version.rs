use super::*;
fn snapshot(p:&V,v:&V)->Result<String>{
    let key=text(&v["snapshotId"]);
    if key.is_empty()||key.len()>80||!key.bytes().all(|b|b.is_ascii_alphanumeric()||matches!(b,b'-'|b'_')){return Err(stale())}
    let path=snapshot::root()?.join("snapshots").join(text(&p["id"])).join(text(&v["number"])).join(key);
    path.to_str().map(String::from).ok_or_else(stale)
}
pub(in crate::projects::plan) fn locate(p:&V,v:&V,source:bool)->Result<(String,String)>{
    if !text(&v["snapshotId"]).is_empty(){
        let dir=text(&v["workspace"]);
        let cwd=if dir.is_empty()&&source{snapshot(p,v)?}else{dir.into()};
        return Ok((cwd,String::new()))
    }
    let commit=if source{text(&v["completedCommit"])}else{""};
    if !commit.is_empty()&&(!matches!(commit.len(),40|64)||!commit.bytes().all(|b|b.is_ascii_hexdigit())){
        return Err(stale())
    }
    Ok((text(&p["cwd"]).into(),commit.into()))
}

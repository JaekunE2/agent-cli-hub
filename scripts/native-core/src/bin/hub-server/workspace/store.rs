use super::*;
use crate::sessions::disk::File;
pub const FILE:&str="data/workspace-contexts.json";
pub fn valid(v:&V)->bool{
    v["schemaVersion"]==1&&v["trustRevision"].is_u64()&&
    v["sessionFolders"].is_object()&&v["trustedFolders"].as_array().is_some_and(|rows|
        rows.iter().all(|r|r["binding"]["key"].is_string()&&r["id"].is_string()&&r["includeDescendants"].is_boolean()))
}
pub fn open()->Result<(File,V)>{
    let file=File::open(FILE).map_err(|_|IO)?;
    let state=file.read().map_err(|_|IO)?.unwrap_or_else(||json!({
        "schemaVersion":1,"trustedFolders":[],"sessionFolders":{},"trustRevision":0
    }));
    if !valid(&state){return Err(IO)}
    Ok((file,state))
}
pub fn with(save:bool,f:impl FnOnce(&mut V)->Result<V>)->Result<V>{
    static WRITE:std::sync::Mutex<()>=std::sync::Mutex::new(());
    let _lock=if save{Some(WRITE.lock().map_err(|_|IO)?)}else{None};
    let (file,mut state)=open()?;
    let out=f(&mut state)?;
    if save{
        file.save(&state).map_err(|(code,_)|if code==Code::CONFLICT{STALE}else{IO})?;
        crate::history::policy::invalidate(FILE);
    }
    Ok(out)
}
pub fn next(input:&V,current:&V)->Result<u64>{
    let rev=input["revision"].as_u64().filter(|n|*n<9_007_199_254_740_991).ok_or("INVALID_REVISION")?;
    if current!=rev{return Err(STALE)}
    Ok(rev+1)
}
pub fn fields(v:&V,required:&[&str],optional:&[&str])->Result<()>{
    if v.as_object().is_none_or(|m|m.keys().any(|k|!required.contains(&k.as_str())&&!optional.contains(&k.as_str())))
        ||required.iter().any(|k|v.get(*k).is_none()){return Err(INVALID)}
    Ok(())
}

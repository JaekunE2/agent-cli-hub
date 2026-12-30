use super::*;
use std::path::PathBuf;
use native_events::feed;
pub fn watch(s:&V,port:u16)->Result<Vec<PathBuf>>{
    match s["trigger"]["event"].as_str(){
        Some("gpu")=>Ok(vec![feed::queue(port).into()]),
        Some("chbook")=>{
            let mut paths=board::paths()?.to_vec();
            paths.push(board::file(s)?);
            Ok(paths)
        }
        _=>Ok(vec![])
    }
}
pub fn values(s:&V,port:u16)->Result<Vec<String>>{
    let event=s["trigger"]["event"].as_str().ok_or(BUSY)?;
    let path=if event=="gpu"{feed::queue(port).into()}else{
        if s["eventBoard"]!=board::scope()?{return Err(invalid("CHBook 연결 대상이 변경되었습니다."))}
        board::file(s)?
    };
    match feed::read(&path).map_err(invalid)?{
        None=>Ok(vec![]),
        Some(data)=>feed::values(event,&data).map_err(invalid)
    }
}
pub fn forge(s:&V)->bool{matches!(s["trigger"]["event"].as_str(),Some("issues"|"mrs"))}
pub fn verify(s:&V,port:u16,result:&V)->Result<()>{
    let current=if forge(s){
        let key=crate::projects::plan::forge_scope(&s["trigger"]).map_err(invalid)?;
        if s["eventBoard"]!=key{return Err(CONFLICT)}
        crate::projects::plan::forge_events(s,false).map_err(invalid)?.ok_or(BUSY)?
    }else{values(s,port)?};
    if !result["eventData"]["entries"].as_array().is_some_and(|entries|
        entries.iter().all(|e|current.iter().any(|id|e==id))){return Err(CONFLICT)}
    Ok(())
}

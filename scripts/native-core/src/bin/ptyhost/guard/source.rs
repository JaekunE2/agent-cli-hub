use super::*;
use std::{fs,io::{Read,ErrorKind},sync::Mutex};
const MAX:u64=32*1024*1024;
const PATH:&str="data/workspace-contexts.json";
type Entry=(Vec<u8>,Arc<Value>);

fn parse(bytes:Vec<u8>,cache:&Mutex<Option<Entry>>)->Option<Arc<Value>>{
    // Recheck the actual bytes for every input. A timestamp or size match cannot grant trust.
    let mut slot=cache.lock().ok()?;
    if let Some((old,state))=slot.as_ref(){
        if old==&bytes{return Some(state.clone())}
    }
    let state=Arc::new(serde_json::from_slice::<Value>(&bytes).ok()?);
    if bytes.len()<=256*1024{*slot=Some((bytes,state.clone()))}
    Some(state)
}
fn plain(m:&fs::Metadata)->bool{
    #[cfg(windows)]{
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes()&0x400!=0{return false}
    }
    !m.is_symlink()
}
pub(super) fn read()->Option<Arc<Value>>{
    static CACHE:Mutex<Option<Entry>>=Mutex::new(None);
    match fs::symlink_metadata("data"){
        Err(e) if e.kind()==ErrorKind::NotFound=>return Some(Arc::new(Value::Null)),
        Ok(m) if plain(&m)&&m.is_dir()=>{},
        _=>return None,
    }
    let meta=match fs::symlink_metadata(PATH){
        Err(e) if e.kind()==ErrorKind::NotFound=>return Some(Arc::new(Value::Null)),
        Ok(m) if plain(&m)&&m.is_file()&&m.len()<=MAX=>m,
        _=>return None,
    };
    let mut bytes=Vec::with_capacity(meta.len() as usize);
    fs::File::open(PATH).ok()?.take(meta.len()+1).read_to_end(&mut bytes).ok()?;
    if bytes.len()as u64!=meta.len(){return None}
    parse(bytes,&CACHE).filter(|v|v.is_object())
}
#[test]
fn workspace_cache_detects_same_length_rewrites(){
    let cache=Mutex::new(None);
    let load=|s:&str|parse(s.as_bytes().to_vec(),&cache);
    let a=load(r#"{"key":"A"}"#).unwrap();
    assert!(Arc::ptr_eq(&a,&load(r#"{"key":"A"}"#).unwrap()));
    assert!(load("{").is_none());
    let b=load(r#"{"key":"B"}"#).unwrap();
    assert_eq!(b["key"],"B");
    assert!(!Arc::ptr_eq(&a,&b));
}

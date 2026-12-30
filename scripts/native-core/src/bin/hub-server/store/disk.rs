use super::*;
use crate::library::files;
use std::sync::Mutex;
const MAX:usize=16*1024*1024;
const APPS:&str="apps.json";
pub fn read(path:&Path,max:usize)->Option<Vec<u8>>{
    let valid=files::absolute(path.to_str()?).ok()?;
    if !files::directory(valid.parent()?).ok()?{return None}
    files::read(&valid,max).ok()?
}
pub fn parse(bytes:&[u8])->Option<V>{
    serde_json::from_slice(bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes)).ok()
}
pub(super) fn snapshot(name:&str)->Result<(Option<Vec<u8>>,V),Fail>{
    let dir=std::env::current_dir().map_err(|_|unavailable())?.join("data");
    let old=if files::directory(&dir).map_err(|_|unavailable())?{
        files::read(&dir.join(name),MAX).map_err(|_|unavailable())?
    }else{None};
    let mut v=match &old{
        Some(bytes)=>parse(bytes).filter(V::is_object).ok_or_else(unavailable)?,
        None=>if name==APPS{json!({"version":1})}else{json!({})}
    };
    if name==APPS{
        for k in ["apps","sources"]{
            if v.get(k).is_none(){v[k]=json!([])}
            if !v[k].is_array(){return Err(unavailable())}
        }
    }else if name=="app-updates.json"&&!v["apps"].is_object(){
        if !v["apps"].is_null(){return Err(unavailable())}
        v["apps"]=json!({});
    }
    Ok((old,v))
}
pub async fn load()->Result<V,Fail>{get(APPS).await}
pub async fn get(name:&'static str)->Result<V,Fail>{
    spawn_blocking(move||snapshot(name).map(|(_,v)|v)).await.map_err(|_|unavailable())?
}
pub async fn update(name:&'static str,change:impl FnOnce(&mut V)->Result<(),Fail>+Send+'static)->Result<V,Fail>{
    spawn_blocking(move||write(name,change)).await.map_err(|_|unavailable())?
}
pub fn write(name:&str,change:impl FnOnce(&mut V)->Result<(),Fail>)->Result<V,Fail>{
    static WRITE:Mutex<()>=Mutex::new(());
    let _guard=WRITE.lock().map_err(|_|unavailable())?;
    let (old,mut v)=snapshot(name)?;
    change(&mut v)?;
    let body=serde_json::to_vec_pretty(&v).map_err(|_|unavailable())?;
    if body.len()>MAX{return Err(unavailable())}
    let dir=std::env::current_dir().map_err(|_|unavailable())?.join("data");
    if !files::directory(&dir).map_err(|_|unavailable())?{std::fs::create_dir(&dir).map_err(|_|unavailable())?}
    let dst=dir.join(name);
    match old{
        Some(raw)=>files::edit(&dst,&body,&raw),
        None=>files::create(&dst,&body)
    }.map_err(|_|fail(Code::CONFLICT,"앱스토어 파일이 변경됐습니다. 다시 확인하세요."))?;
    Ok(v)
}

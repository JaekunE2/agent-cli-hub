use super::*;
mod view;
pub(in crate::remote::access) use view::summary as job_summary;
mod find;
pub(super) use find::{all,existing,reply};
const WEEK:u64=7*24*60*60*1000;
const KEY:&str="dot-jobs.json";
pub(super) fn valid(s:&str)->bool{
    s.rsplit_once('/').is_some_and(|(id,n)|!id.contains(char::is_control)&&!id.is_empty()&&id.len()<=180&&
        matches!(n.len(),1|2)&&n.bytes().all(|v|v.is_ascii_digit()))
}
fn load(f:&File)->Result<Vec<V>>{
    let mut d=f.read()?.unwrap_or_else(||json!([]));
    let a=d.as_array_mut().ok_or(IO)?;
    if a.iter().any(|x|text(&x["id"]).is_empty()||text(&x["key"]).is_empty()||!x["at"].is_u64()){return Err(IO)}
    a.retain(|j|now().saturating_sub(j["at"].as_u64().unwrap_or(0))<WEEK);
    Ok(std::mem::take(a))
}
pub(super) fn reserve(b:&V)->Result<(V,bool)>{
    let _g=WRITE.lock().map_err(|_|IO)?;
    let f=file(KEY)?;
    let mut a=load(&f)?;
    let key=text(&b["dispatchKey"]);
    let hash=crate::hex(&Sha256::digest(b.to_string()));
    if let Some(j)=a.iter().find(|j|!key.is_empty()&&j["key"]==key||j["nonce"]==hash&&
        now().saturating_sub(j["at"].as_u64().unwrap_or(0))<10000){return Ok((j.clone(),true))}
    if a.len()>=1024{return Err((Code::TOO_MANY_REQUESTS,"추적 가능한 Dot 작업 수를 초과했습니다."))}
    let item=json!({"id":secret()?,"key":if key.is_empty(){&hash}else{key},"at":now(),"nonce":hash});
    a.push(item.clone());
    f.save(&V::Array(a))?;
    Ok((item,false))
}
fn update(key:&str,f:impl FnOnce(&mut V))->Result<V>{
    let _g=WRITE.lock().map_err(|_|IO)?;
    let file=file(KEY)?;
    let mut a=load(&file)?;
    let j=a.iter_mut().find(|j|j["id"]==key).ok_or(CHANGED)?;
    f(j);
    let out=j.clone();
    file.save(&V::Array(a))?;
    Ok(out)
}
pub(super) fn bind(key:&str,t:&V)->Result<V>{
    update(key,|j|{
        let bound=binding(t);
        for (k,v) in bound.as_object().unwrap(){j[k]=v.clone()}
        j["title"]=t["title"].clone()
    })
}
pub(super) fn finish(key:&str,r:&V)->Result<V>{
    update(key,|j|{j["submitted"]=true.into();j["queueId"]=r["queueId"].clone()})
}

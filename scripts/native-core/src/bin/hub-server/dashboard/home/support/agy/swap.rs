use super::*;
mod list;
mod cache;
mod executable;
#[cfg(test)]mod tests;

pub(super) fn start(force:bool)->Option<PathBuf>{
    let exe=executable::find()?;
    cache::start(&exe,force,None).ok()?;
    Some(exe)
}
pub(super) fn view(v:&mut V,bin:Option<PathBuf>,force:bool){
    let Some(exe)=bin else{return};
    let Ok((items,loading,failed))=cache::get(&exe,force)else{return};
    v["swapAccounts"]=json!(items);
    v["swapAvailable"]=true.into();
    v["swapRefreshing"]=loading.into();
    if failed{v["swapError"]="AGY 계정 목록을 업데이트하지 못했습니다.".into()}
}
pub(in crate::dashboard::home::support) fn change(b:Option<V>,terms:&[V])->Result<V>{
    let b=b.ok_or(BAD)?;
    if !b.as_object().is_some_and(|m|m.keys().all(|k|matches!(k.as_str(),"account"|"restartOpen")))||
        b.get("restartOpen").is_some_and(|v|!v.is_boolean()){return Err(BAD)}
    let raw=text(&b["account"]);
    let id=email(raw.strip_prefix("agyswap:").unwrap_or(raw)).ok_or(BAD)?;
    if id.starts_with('-'){return Err(BAD)}
    let exe=executable::find().ok_or(IO)?;
    cache::start(&exe,true,Some(id.clone()))?;
    let (items,pending,failed)=cache::get(&exe,true)?;
    if failed||pending{return Err(CONFLICT)}
    let picked=items.iter().find(|v|v["email"]==id&&v["active"]==true).ok_or(CONFLICT)?;
    let skipped=terms.iter().filter(|t|b["restartOpen"]==true&&t["agent"]=="agy"&&t["exited"].is_null())
        .map(|t|json!({"oldId":t["id"],"reason":"실행 중인 터미널을 보존했습니다."})).collect::<Vec<_>>();
    Ok(json!({"ok":true,"account":picked,"accounts":items,"restartedTerms":[],"skippedTerms":skipped}))
}

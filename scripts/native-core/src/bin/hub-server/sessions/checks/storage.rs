use super::*;
fn file(key:&str)->Result<disk::File>{
    let name=key.replace(':',"%3A").replace('@',"%40");
    disk::File::open(format!("data/session-checks/{name}.json"))
}
fn valid(url:&str)->bool{
    if url.len()>500{return false}
    let Some((host,path))=url.strip_prefix("https://").and_then(|v|v.split_once('/'))else{return false};
    let site=std::env::var("GITLAB_HOST").ok().filter(|s|!s.is_empty()).unwrap_or_else(||"gitlab.com".into());
    if host=="github.com"||host!=site||!host.bytes().all(|c|c.is_ascii_alphanumeric()||b"._-".contains(&c)){return false}
    let Some((repo,link))=path.rsplit_once("/-/")else{return false};
    let Some((kind,id))=link.split_once('/')else{return false};
    matches!(kind,"issues"|"jobs")&&!id.is_empty()&&!id.starts_with('0')&&id.bytes().all(|b|b.is_ascii_digit())&&
        repo.contains('/')&&!repo.to_ascii_lowercase().ends_with(".git")&&repo.split('/').all(|p|
            !matches!(p,""|"."|"..")&&p.bytes().all(|c|c.is_ascii_alphanumeric()||b"._-".contains(&c)))
}
fn clean(v:&V)->Result<V>{
    let rows=v["items"].as_array().filter(|v|v.len()<=120).ok_or(INVALID)?;
    let mut items=vec![];
    for row in rows{
        let s=text(&row["text"]);
        if s.trim().is_empty()||s.encode_utf16().count()>240||!row["done"].is_boolean(){return Err(INVALID)}
        let mut item=json!({"text":s.trim(),"done":row["done"]});
        if !row["url"].is_null()&&row["url"]!=""{
            if !valid(text(&row["url"])){return Err((Code::BAD_REQUEST,"등록된 GitLab 주소를 확인하세요."))}
            item["url"]=row["url"].clone()
        }
        items.push(item)
    }
    let rev=v["revision"].as_u64().filter(|n|*n<9_007_199_254_740_991).ok_or(INVALID)?;
    Ok(json!({"revision":rev,"items":items}))
}
pub(super) fn handle(key:&str,old:Option<&str>,b:Option<V>)->Result<V>{
    let target=file(key)?;
    let prior=target.read()?;
    let source=if prior.is_none(){old.map(file).transpose()?}else{None};
    let fallback=source.as_ref().map(|f|f.read()).transpose()?.flatten();
    let migrate=fallback.is_some();
    let current=prior.or(fallback).map(|v|clean(&v)).transpose()?.unwrap_or_else(||json!({"revision":0,"items":[]}));
    let mut next=current;
    let write=b.is_some();
    if let Some(v)=b{
        if v.as_object().is_none_or(|m|m.len()!=2){return Err(INVALID)}
        if v["revision"]!=next["revision"]{return Err(CONFLICT)}
        next=clean(&v)?;
        next["revision"]=json!(next["revision"].as_u64().ok_or(IO)?+1);
    }
    if write||migrate{target.save(&next)?}
    if migrate{source.ok_or(IO)?.remove()?}
    Ok(next)
}

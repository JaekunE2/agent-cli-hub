use super::*;
mod github;
pub(super) const BAD:&str="원격 저장소의 요청과 읽기 권한을 확인하세요.";
pub(super) const AUTH:&str="저장소 로그인과 요청 권한을 확인하세요.";
const LIMIT:usize=8*1024*1024;
pub(super) type Page=(V,Option<bool>);
#[cfg(not(test))]
fn token(lab:bool)->Option<String>{
    let names:&[&str]=if lab{&["GITLAB_TOKEN"]}else{&["GH_TOKEN","GITHUB_TOKEN","CCD_GITHUB_TOKEN"]};
    names.iter().find_map(|k|std::env::var(k).ok().filter(|s|!s.trim().is_empty()))
}
#[cfg(test)]
fn token(_:bool)->Option<String>{None}
async fn call(s:&Site,path:&str,body:Option<&V>)->Fetch<Page>{
    if !path.starts_with('/')||path.contains(['\\','{','}','\r','\n']){return Err(BAD)}
    let secret=token(s.lab);
    if !s.lab&&secret.is_none(){
        if let Some(reply)=github::call(s,path,body).await{return reply}
    }
    if body.is_some()&&secret.is_none()&&!cfg!(test){return Err(AUTH)}
    #[cfg(not(test))]
    let http=crate::relay::http_client().ok_or(BAD)?;
    #[cfg(test)]
    let http={
        if !s.api.starts_with("http://127.0.0.1:"){return Err(BAD)}
        reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
            .timeout(std::time::Duration::from_secs(3)).build().map_err(|_|BAD)?
    };
    let url=format!("{}{path}",s.api);
    let mut req=if let Some(b)=body{http.post(url).json(b)}else{http.get(url)}
        .header("User-Agent","agent-cli-hub").header("Accept","application/json");
    if let Some(key)=secret{
        req=if s.lab{req.header("PRIVATE-TOKEN",key)}else{req.bearer_auth(key)};
    }
    let mut res=req.send().await.map_err(|_|BAD)?;
    if !res.status().is_success(){return Err(if matches!(res.status().as_u16(),401|403){AUTH}else{BAD})}
    let next=|name:&str|res.headers().get(name)?.to_str().ok();
    let more=next("x-next-page").map(|v|!v.is_empty()).or_else(||
        next("link").map(|s|s.contains("rel=\"next\"")||s.contains("rel=next")));
    let mut data=vec![];
    while let Some(part)=res.chunk().await.map_err(|_|BAD)?{
        if data.len()+part.len()>LIMIT{return Err(BAD)}
        data.extend_from_slice(&part)
    }
    if s.lab&&path.starts_with("/jobs/")&&path.ends_with("/trace"){
        let tail=&data[data.len().saturating_sub(16384)..];
        return Ok((json!(String::from_utf8_lossy(tail)),None))
    }
    Ok((serde_json::from_slice(&data).map_err(|_|BAD)?,more))
}
pub(super) async fn get(s:&Site,path:&str)->Fetch<V>{Ok(call(s,path,None).await?.0)}
pub(super) async fn create(s:&Site,path:&str,body:V)->Fetch<V>{Ok(call(s,path,Some(&body)).await?.0)}
mod pages;
pub(super) use pages::all;

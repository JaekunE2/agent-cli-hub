use super::*;
mod cli;
#[cfg(test)]mod tests;
enum Public<'a>{Owner(&'a str),Release(&'a str)}
fn endpoint(url:&str)->Option<Public<'_>>{
    let path=url.strip_prefix("https://api.github.com/")?;
    if let Some(repo)=path.strip_prefix("repos/").and_then(|s|s.strip_suffix("/releases/latest")){
        if registry::repo(repo).as_deref()?==repo.to_ascii_lowercase(){
            return Some(Public::Release(path.strip_suffix("/releases/latest")?))
        }
    }
    let (user,page)=path.strip_prefix("users/")?.split_once("/repos?type=owner&per_page=100&page=")?;
    if !user.is_empty()&&user.len()<=39&&user.as_bytes()[0].is_ascii_alphanumeric()&&
        user.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'-')&&page.parse::<u8>().is_ok_and(|p|(1..=100).contains(&p)){
        return Some(Public::Owner(path))
    }
    None
}
fn query(url:&str,mut read:impl FnMut(&str)->Option<V>)->Option<(V,bool)>{
    match endpoint(url)?{
        Public::Owner(p)=>{
            let mut values=read(p)?;
            let list=values.as_array_mut()?;
            let next=list.len()==100;
            list.retain(|v|v["private"]==false);
            Some((values,next))
        }
        Public::Release(p)=>{
            if read(p)?["visibility"]!="public"{return None}
            let r=read(&format!("{p}/releases/latest"))?;
            Some((json!({"tag_name":r["tag_name"],"assets":r["assets"]}),false))
        }
    }
}
pub(in crate::store) async fn metadata(res:&reqwest::Response,max:usize)->Option<(V,bool)>{
    if res.status()!=Code::FORBIDDEN||res.headers().get("x-ratelimit-remaining")?!="0"||
        res.headers().contains_key("retry-after"){return None}
    let url=res.url().as_str().to_owned();
    endpoint(&url)?;
    let job=spawn_blocking(move||query(&url,|path|disk::parse(&cli::read(path)?)));
    let v=tokio::time::timeout(Duration::from_secs(8),job).await.ok()?.ok()??;
    (v.0.to_string().len()<=max).then_some(v)
}
pub(crate) use cli::private;

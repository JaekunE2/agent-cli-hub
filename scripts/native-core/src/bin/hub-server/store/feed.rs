use super::*;
use std::time::Duration;
mod discover;
pub(super) mod github;
pub use discover::{owner,shared};

async fn request(url:&str,max:usize)->Option<(V,bool)>{
    let mut r=crate::relay::http_client()?.get(url)
        .header("user-agent","Agent-CLI-Hub").send().await.ok()?;
    if r.status()==Code::FORBIDDEN{return github::metadata(&r,max).await}
    if !r.status().is_success()||r.content_length().is_some_and(|n|n>max as u64){return None}
    let next=r.headers().get("link").and_then(|v|v.to_str().ok()).is_some_and(|s|s.contains("rel=\"next\""));
    let mut raw=Vec::new();
    while let Some(part)=r.chunk().await.ok()?{
        if raw.len()+part.len()>max{return None}
        raw.extend_from_slice(&part)
    }
    let data=spawn_blocking(move||disk::parse(&raw)).await.ok()??;
    Some((data,next))
}
pub async fn fetch(url:&str,max:usize)->Option<V>{Some(request(url,max).await?.0)}

fn local(path:&str)->Option<(std::path::PathBuf,V)>{
    let source=registry::source(path)?;
    let path=Path::new(source["path"].as_str()?);
    if crate::library::files::directory(path).unwrap_or(false){
        if let Some(single)=disk::read(&path.join("app.json"),128*1024).and_then(|b|disk::parse(&b)){
            return Some((path.to_owned(),json!({"apps":[{"repo":path,"name":single["name"],
                "description":single["description"]}]})))
        }
        return Some((path.to_owned(),disk::parse(&disk::read(&path.join("catalog.json"),1048576)?)?))
    }
    Some((path.parent()?.to_owned(),disk::parse(&disk::read(path,1048576)?)?))
}
pub async fn registry(source:V)->Option<(Vec<V>,String)>{
    let remote=if let Some(s)=source.get("url"){
        let address=s.as_str()?;
        if !address.starts_with("https://")&&!address.starts_with("http://"){return None}
        let link=registry::source(address)?;
        Some(fetch(link["url"].as_str()?,1048576).await?)
    }else{None};
    spawn_blocking(move||{
        let (base,data)=if let Some(data)=remote{(None,data)}else{
            let (p,data)=local(source["path"].as_str()?)?;
            (Some(p),data)
        };
        let entries=registry::entries(&source,&data,base.as_deref())?;
        let submit=text(&data["registry"]["submitUrl"]);
        let safe=submit.to_ascii_lowercase().starts_with("https://github.com/")&&submit.len()<=2048;
        Some((entries,if safe{submit.into()}else{String::new()}))
    }).await.ok()?
}

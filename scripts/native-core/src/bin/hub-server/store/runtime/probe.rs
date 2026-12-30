use super::*;
use reqwest::{Client,Response};
use std::sync::LazyLock;

pub(super) enum State{Available(Option<String>),Occupied,Closed}
const MAX:usize=16*1024;
async fn read(mut res:Response)->Option<V>{
    if !res.status().is_success()||res.content_length().is_some_and(|n|n>MAX as u64)||
        !res.headers().get("content-type")?.to_str().ok()?.to_ascii_lowercase().contains("json"){return None}
    let mut body=Vec::new();
    while let Some(chunk)=res.chunk().await.ok()?{
        if body.len()+chunk.len()>MAX{return None}
        body.extend_from_slice(&chunk)
    }
    disk::parse(&body).filter(V::is_object)
}

pub(super) async fn check(app:&V,addr:SocketAddr)->State{
    static CLIENT:LazyLock<Option<Client>>=LazyLock::new(||Client::builder().no_proxy()
        .redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_millis(900)).build().ok());
    static VERSION:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(r"^[vV]?[0-9][a-zA-Z0-9._+-]{0,78}$").unwrap());
    let Some(client)=CLIENT.as_ref()else{return State::Occupied};
    let path=text(&app["healthPath"]);
    let explicit=!path.is_empty();
    let route=if explicit{path}else{"/health"};
    if !route.starts_with('/')||route.starts_with("//")||route.len()>256||route.contains("..")
        ||!route.bytes().all(|b|b.is_ascii_alphanumeric()||b"_./-".contains(&b)){return State::Occupied}
    if free(addr){return State::Closed}
    let Ok(res)=client.get(format!("http://{addr}{route}")).send().await else{return State::Occupied};
    if let Some(data)=read(res).await{
        let id=app["storeSource"]["manifestId"].as_str().unwrap_or(text(&app["id"]));
        let known=data["app"]==id&&!id.is_empty();
        if !text(&data["app"]).is_empty()&&!known{return State::Occupied}
        if (explicit||known)&&data["version"].is_string(){
            return State::Available(data["version"].as_str().filter(|s|VERSION.is_match(s)).map(str::to_owned))
        }
    }
    if !explicit&&client.get(format!("http://{addr}/")).send().await.is_ok_and(|r|r.status().is_success()){
        return State::Available(None)
    }
    State::Occupied
}

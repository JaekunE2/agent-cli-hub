use super::*;
use axum::{extract::OriginalUri,response::{Response,IntoResponse},http::Uri};
use reqwest::Url;
use std::sync::OnceLock;
mod entry;
mod frame;
mod bridge;
mod hud;
mod team;
static APPS:OnceLock<Vec<V>>=OnceLock::new();
pub(super) fn init(config:&V){
    let items=if config["webApps"].is_array(){rows(&config["webApps"])}else{rows(&config["apps"])};
    let mut ids=std::collections::HashSet::new();
    let _=APPS.set(items.iter().filter(|a|entry::valid(a)&&ids.insert(text(&a["id"]).to_owned()))
        .take(100).cloned().collect());
}
fn apps()->&'static [V]{APPS.get().map_or(&[],Vec::as_slice)}
pub(super) fn remote()->bool{apps().iter().any(|a|entry::remote(a).is_some())}
pub(super) fn remote_list()->V{
    json!({"apps":apps().iter().filter_map(|a|{
        let mut info=entry::describe(a);
        info["remoteUrl"]=json!(entry::remote(a)?);
        info["sourcePort"]=json!(entry::local(a)?.port()?);
        Some(info)
    }).collect::<Vec<_>>()})
}
async fn all()->Vec<V>{
    let mut active=apps().to_vec();
    let store=crate::store::apps::web_apps().await;
    for app in store{
        if entry::valid(&app)&&!active.iter().any(|o|o["id"]==app["id"]){active.push(app)}
    }
    active
}
async fn list(headers:HeaderMap)->Reply{
    if !crate::sessions::local(&headers){return reply(Err(DENIED))}
    let apps=all().await;
    reply(Ok(json!({"apps":apps.iter().map(entry::describe).collect::<Vec<_>>()})))
}
pub(super) fn routes()->Router<Hub>{
    Router::new().route("/api/webapps",get(list))
        .route("/api/webapps/{id}/view/",get(frame::show))
        .route("/api/webapps/{id}/view/{*path}",get(frame::show))
        .route("/api/webapps/{id}/bridge/{op}",get(bridge::models).post(bridge::send))
        .route("/api/webapps/ai-relay/team",post(team::call).layer(DefaultBodyLimit::max(60_000)))
        .merge(hud::routes())
}

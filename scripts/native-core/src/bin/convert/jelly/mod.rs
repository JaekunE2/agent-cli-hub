use axum::{Router,http::{HeaderMap,StatusCode,Uri},extract::State,routing::get,response::{IntoResponse,Response}};
use std::{io,net::TcpListener,path::{Path,PathBuf},sync::Arc};
mod asset;
mod policy;

struct Site{
    root:PathBuf,
    host:String,
    csp:String,
}
pub fn start(root:PathBuf,hub:Option<u16>)->io::Result<String>{
    if asset::file(&root,"/").is_none(){return Err(io::ErrorKind::NotFound.into())}
    let socket=TcpListener::bind(("127.0.0.1",0))?;
    let host=socket.local_addr()?.to_string();
    socket.set_nonblocking(true)?;
    let listener=tokio::net::TcpListener::from_std(socket)?;
    let site=Site{root,host:host.clone(),csp:policy::csp(hub)};
    let app=Router::new().fallback_service(get(serve).with_state(Arc::new(site)));
    tokio::spawn(async move{let _=axum::serve(listener,app).await;});
    Ok(format!("http://{host}"))
}
async fn serve(State(site):State<Arc<Site>>,h:HeaderMap,u:Uri)->Response{
    if h.get("host").and_then(|x|x.to_str().ok())!=Some(site.host.as_str())||
        h.contains_key("forwarded")||h.keys().any(|k|k.as_str().starts_with("x-forwarded-")){
        return StatusCode::FORBIDDEN.into_response()
    }
    let folder=site.root.clone();
    let path=u.path().to_owned();
    let out=tokio::task::spawn_blocking(move||asset::read(&folder,&path)).await;
    let Ok(Some((ty,data)))=out else{return StatusCode::NOT_FOUND.into_response()};
    (policy::headers(&site.csp,u.path(),ty),data).into_response()
}

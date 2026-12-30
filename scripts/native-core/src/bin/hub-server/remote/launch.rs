use super::*;
use crate::launch::{remote_args,start_pty,terminal_id};
mod command;
mod attach;
pub(super) async fn reattach(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return error(NO)}
    if !h.host.launch||!b.is_object()||text(&b["id"]).is_empty(){return error(BAD)}
    match attach::resume(&h,b).await{Ok(v)=>(Code::OK,Json(v)),Err(e)=>e}
}
pub(crate) async fn open(h:&Hub,b:V,stamp:Option<String>)->std::result::Result<V,Reply>{
    let _guard=HOSTS.read().await;
    let mut body=tokio::task::spawn_blocking(move||command::start(&b)).await.map_err(|_|error(IO))??;
    if let Some(stamp)=stamp{body["meta"]["launchStamp"]=stamp.into()}
    start_pty(h,body).await
}
fn server(id:&str)->Result<V>{
    let s=servers::find(id)?;
    registry::validate::server(&s)?;
    if s["remoteCliEnabled"]==false{return Err((Code::FORBIDDEN,"이 서버의 원격 CLI 실행이 꺼져 있습니다."))}
    Ok(s)
}
fn identity(s:&V)->String{
    let endpoint=json!([s["id"],s["ssh"],s["port"].as_u64().unwrap_or(22),s["key"]]);
    crate::schedule::storage::digest(endpoint.to_string().as_bytes())
}
fn spec(s:&V,mut meta:V,script:String)->std::result::Result<V,Reply>{
    let cmd=ssh::executable().map_err(error)?;
    let mut args=ssh::args(s,true).map_err(error)?;
    args.push(script);
    let mut vars=json!({"TERM":"xterm-256color"});
    for k in ["SystemRoot","WINDIR","HOME","USERPROFILE","TEMP","TMP","LOCALAPPDATA","SSH_AUTH_SOCK"]{
        if let Ok(v)=std::env::var(k){vars[k]=v.into()}
    }
    meta["spawnedAt"]=crate::usage::millis().into();
    Ok(json!({"id":terminal_id()?,"cmd":cmd,"args":args,"meta":meta,"env":vars}))
}

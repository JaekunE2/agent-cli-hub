use super::*;
use base64::engine::general_purpose::URL_SAFE_NO_PAD as URL;
use std::{fs,io::Write};
use sha2::{Digest,Sha256};
mod auth;
#[cfg(test)]mod tests;
mod status;
pub(crate) use status::{pickle_enabled,pickle_status};
mod assistant;
mod android;
mod settings;
mod pump;
mod tasks;
pub(super) mod share;
mod files;
pub(super) use files::public_upload;
mod public;
mod api;
mod listen;
pub(super) use listen::active;
pub(super) fn diagnostic()->String{
    if !pickle_enabled(){return "사용 안 함".into()}
    match tasks::get(){
        Ok(d)=>format!("작업 {}건 조회{}",rows(&d["items"]).len(),if active(7792){""}else{" · 외부 수신 꺼짐"}),
        Err(_)=>"작업 목록 조회 실패".into()
    }
}
pub(super) fn start(h:Hub){status::init(&h);tasks::start(&h);files::speech(&h);share::approval::start(&h);listen::start(h)}
const BASE:&str="/api/plugins/pickle";
#[cfg(not(test))]
fn root_path()->Result<PathBuf>{Ok("data/plugins/pickle".into())}
#[cfg(test)]
static TEST_ROOT:Mutex<Option<PathBuf>>=Mutex::new(None);
#[cfg(test)]
fn root_path()->Result<PathBuf>{TEST_ROOT.lock().unwrap().clone().ok_or(IO)}
const INVALID:Error=(Code::BAD_REQUEST,"피클 요청 내용을 확인하세요.");
const ABSENT:Error=(Code::NOT_FOUND,"피클 항목을 찾지 못했습니다.");
const DENY:Error=(Code::FORBIDDEN,"피클 접근을 허용하지 않았습니다.");
const COLLISION:Error=(Code::CONFLICT,"피클 항목이 변경되었습니다. 목록을 새로고침하세요.");
static WRITE:Mutex<()>=Mutex::new(());
fn iso()->String{chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true)}
fn file(name:&str)->Result<File>{File::open(root_path()?.join(name))}
fn data(name:&str)->Result<V>{
    let value=file(name)?.read()?.unwrap_or_else(||json!({}));
    if !value.is_object(){return Err(IO)}
    Ok(value)
}
fn clean(s:&str,n:usize)->String{
    s.replace("\r\n","\n").replace('\r',"\n").chars().filter(|c|!c.is_control()||matches!(c,'\n'|'\t'))
        .collect::<String>().trim().chars().take(n).collect()
}
fn respond(r:Result<V>)->Response{
    let mut out=match r{Ok(v)=>Json(v).into_response(),Err(e)=>error(e).into_response()};
    out.headers_mut().insert("cache-control","private, no-store".parse().unwrap());
    out
}
pub(super) fn routes()->Router<Hub>{
    Router::new().route(BASE,get(api::local))
        .route("/api/plugins/pickle/upload",post(files::local_upload))
        .route("/api/plugins/pickle/{*op}",get(api::local).post(api::local))
}
pub(super) async fn bridge(h:Hub,origin:String,m:Method,uri:Uri,headers:HeaderMap,b:Bytes)->Response{
    if !active(7792){return Code::NOT_FOUND.into_response()}
    public::serve(h,origin,"/pickle",m,uri,headers,b).await
}

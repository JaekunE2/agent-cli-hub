use super::Hub;
use axum::{extract::{Query,State,Request},middleware::Next,response::{IntoResponse,Response},http::{HeaderMap,StatusCode},Json};
use serde_json::json;
use std::{fs,io::{self,Write},collections::HashMap};
use subtle::ConstantTimeEq;
mod launch;
pub use launch::issue;
pub struct Keys{pub token:String,cookie:String,launch:launch::Ticket}
pub(super) fn random()->io::Result<String>{
    let mut bytes=[0u8;32];
    getrandom::fill(&mut bytes).map_err(|_|io::Error::other("Random source unavailable"))?;
    Ok(bytes.iter().map(|b|format!("{b:02x}")).collect())
}
impl Keys{
    #[cfg(test)]
    pub(crate) fn synthetic()->Self{Self{token:random().unwrap(),cookie:random().unwrap(),launch:Default::default()}}
    pub fn load()->io::Result<Self>{
        if !std::path::Path::new(".token").try_exists()?{
            let token=random()?;
            let mut options=fs::OpenOptions::new();
            #[cfg(unix)] {use std::os::unix::fs::OpenOptionsExt;options.mode(0o600);}
            options.create_new(true).write(true).open(".token")?.write_all(token.as_bytes())?;
        }
        let meta=fs::symlink_metadata(".token")?;
        if !meta.is_file()||meta.len()>1026{return Err(io::ErrorKind::InvalidData.into())}
        let token=fs::read_to_string(".token")?.trim().to_owned();
        if token.is_empty()||token.len()>1024||!token.bytes().all(|b|b.is_ascii_graphic()){
            return Err(io::ErrorKind::InvalidData.into())
        }
        Ok(Self{token,cookie:random()?,launch:Default::default()})
    }
}
fn same(a:&str,b:&str)->bool{bool::from(a.as_bytes().ct_eq(b.as_bytes()))}
fn value<'a>(h:&'a HeaderMap,k:&str)->&'a str{
    h.get(k).and_then(|v|v.to_str().ok()).unwrap_or("")
}
pub async fn check(State(h):State<Hub>, Query(q):Query<HashMap<String,String>>,
                   mut req:Request,next:Next)->Response{
    let headers=req.headers();
    let host=value(headers,"host");
    let key=&h.auth;
    let direct=same(value(headers,"x-token"),&key.token)||q.get("t").is_some_and(|v|same(v,&key.token));
    let session=value(headers,"cookie").split(';').any(|s|
        s.trim().strip_prefix("hub_tok=").is_some_and(|v|same(v,&key.cookie)));
    let local=host==format!("127.0.0.1:{}",h.port)||host==format!("localhost:{}",h.port);
    if !local||headers.get_all("x-token").iter().count()>1||
        (headers.contains_key("origin")&&value(headers,"origin")!=format!("http://{host}"))||
        value(headers,"sec-fetch-site")=="cross-site"{
        return StatusCode::UNAUTHORIZED.into_response()
    }
    if req.method()==axum::http::Method::GET && req.uri().path()=="/" {
        if let Some(code)=q.get("launch"){return launch::redeem(&h,code)}
    }
    if !(direct||session){
        return (StatusCode::UNAUTHORIZED,Json(json!({"error":"bad token"}))).into_response()
    }
    let _writing=if !matches!(req.method().as_str(),"GET"|"HEAD"|"OPTIONS")&&req.uri().path()!="/api/desktop/shutdown"{
        let Some(lease)=crate::activity::begin(&h,"허브 요청")else{
            return (StatusCode::SERVICE_UNAVAILABLE,Json(json!({"error":"허브 재시작 중입니다."}))).into_response()
        };
        Some(lease)
    }else{None};
    req.extensions_mut().insert(direct);
    let response=next.run(req).await;
    if response.status()==StatusCode::INTERNAL_SERVER_ERROR{crate::diagnostics::report("http-request","HTTP_500")}
    response
}
pub async fn cookie(State(h):State<Hub>,axum::Extension(direct):axum::Extension<bool>)->Response{
    let mut out=Json(json!({"ok":true,"cookie":true})).into_response();
    if direct{attach(&h,&mut out)}
    out
}
pub fn attach(h:&Hub,out:&mut Response){
    let v=format!("hub_tok={}; HttpOnly; SameSite=Strict; Path=/",h.auth.cookie);
    out.headers_mut().insert("set-cookie",v.parse().unwrap());
}

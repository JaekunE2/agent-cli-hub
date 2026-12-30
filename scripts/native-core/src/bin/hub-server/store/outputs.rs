use super::*;
use axum::{extract::Path as Id,response::{IntoResponse,Response}};
use crate::{archive::file,library::files as safe};
use std::{fs,path::PathBuf};
mod scan;
mod read;
mod delete;
mod ownership;
pub use delete::{remove,purge_paths};

fn denied()->Fail{fail(Code::FORBIDDEN,"허용되지 않은 파일 경로입니다.")}
fn missing()->Fail{fail(Code::NOT_FOUND,"등록된 앱 산출물이 없습니다.")}
fn filename(s:&str)->Result<(),Fail>{
    if s.is_empty()||s.contains(['\\','/',':'])||s==".."||s=="."||s.chars().any(char::is_control){
        return Err(denied())
    }
    Ok(())
}
pub(super) fn list(app:&V)->Result<V,Fail>{
    let views=scan::collect(app,true)?;
    let data=scan::collect(app,false)?;
    Ok(json!({"views":views,"data":data}))
}
pub async fn files(h:HeaderMap,Id(id):Id<String>)->Reply{
    local(&h)?;
    let app=app(&id).await?;
    spawn_blocking(move||list(&app).map(Json)).await.map_err(|_|unavailable())?
}
pub async fn data(h:HeaderMap,Id(id):Id<String>,Query(q):Query<Params>)->Reply{
    local(&h)?;
    let app=app(&id).await?;
    spawn_blocking(move||read::data(&app,&q)).await.map_err(|_|unavailable())?
}
pub async fn view(h:HeaderMap,Id(id):Id<String>,Query(q):Query<Params>)->Result<Response,Fail>{
    let name=q.get("file").filter(|s|!s.is_empty()).cloned().unwrap_or_else(||"latest".into());
    view_file(h,Id((id,name))).await
}
pub async fn view_file(h:HeaderMap,Id((id,name)):Id<(String,String)>)->Result<Response,Fail>{
    local(&h)?;
    let app=app(&id).await?;
    let (_,body)=spawn_blocking(move||read::load(&app,&name,true)).await.map_err(|_|unavailable())??;
    Ok(([("content-type","text/html; charset=utf-8"),("cache-control","no-store"),
        ("content-security-policy","sandbox; default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; img-src data:; style-src 'unsafe-inline'"),
        ("x-content-type-options","nosniff"),("referrer-policy","no-referrer")],body).into_response())
}

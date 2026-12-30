use super::*;
mod review;
mod region;
mod storage;
mod snapshot;
mod listing;
mod create;
mod capture;
use storage::Book;
const LIMIT:usize=8*1024*1024;
fn missing()->Fail{fail(Code::NOT_FOUND,"검토 기록이나 첨부 파일을 찾을 수 없습니다.")}
fn bad()->Fail{fail(Code::BAD_REQUEST,"검토 대상이나 코멘트를 확인하세요.")}
fn valid(id:&str)->bool{crate::history::files::valid(id)}
pub async fn get(h:HeaderMap,State(hub):State<Hub>,Query(q):Query<Params>)->Result<Response,Fail>{
    local(&h)?;
    run(hub,q,None,false).await
}
pub async fn post(h:HeaderMap,State(hub):State<Hub>,Query(q):Query<Params>,Json(b):Json<V>)->Result<Response,Fail>{
    local(&h)?;
    run(hub,q,Some(b),false).await
}
pub(super) async fn run(hub:Hub,q:Params,input:Option<V>,remote:bool)->Result<Response,Fail>{
    let (key,_)=target::resolve(&hub,&json!(q),false).await?;
    let terms=if input.as_ref().is_some_and(|b|b["operation"]=="create")||input.is_none()&&!q.contains_key("version"){
        hub.host.display(&hub.auth.token).await.map_err(|_|error())?.0
    }else{vec![]};
    spawn_blocking(move||{
        static LOCK:std::sync::Mutex<()>=std::sync::Mutex::new(());
        let _lock=LOCK.lock().map_err(|_|error())?;
        let name=q.get("path").ok_or_else(bad)?;
        let source=if remote{super::remote::resolve(&key,name)?}else{name.clone()};
        let book=Book::new(key,source,remote)?;
        let id=q.get("id").map(String::as_str).unwrap_or("");
        if let Some(b)=input{return review::write(&book,id,&b,&terms)}
        if let Some(ver)=q.get("version"){return snapshot::serve(&book,id,ver,q.contains_key("focus"))}
        listing::load(&book,id,&terms)
    }).await.map_err(|_|error())?
}
fn response(v:V,code:Code)->Response{
    (code,[("cache-control","no-store")],Json(v)).into_response()
}

use super::*;
use axum::extract::Path;
mod records;
use std::path::PathBuf;

fn unavailable()->Reply{error(StatusCode::NOT_FOUND,"검증할 앱, 대화 또는 예약 실행을 찾을 수 없습니다.")}
pub(super) fn root(b:&V,terms:&[V])->ResultRun<PathBuf>{
    let sid=text(&b["sid"]);
    if !sid.is_empty()&&terms.iter().any(|t|t["sessionId"]==sid&&t["exited"].is_null()&&t["remoteRun"]==true){
        return Err(conflict())
    }
    crate::dashboard::home::workspace_dir(b,terms).ok_or_else(unavailable)
}
fn validate(app:Option<&str>,b:&mut V)->bool{
    if !b.as_object().is_some_and(|o|o.keys().all(|k|matches!(k.as_str(),
        "appId"|"sid"|"scheduleRunId"|"behavior"|"previousId"|"path")))||
        b.get("scheduleRunId").is_some_and(|v|text(v).is_empty()){return false}
    if let Some(id)=app{
        if id.is_empty()||!id.bytes().all(|v|v.is_ascii_lowercase()||v.is_ascii_digit()||b"_-".contains(&v))||
            b.get("appId").is_some_and(|v|*v!=id)||b.get("sid").is_some()||b.get("scheduleRunId").is_some(){return false}
        b["appId"]=json!(id);true
    }else{
        let sid=text(&b["sid"]);
        b.get("appId").is_none()&&(crate::history::files::valid(sid)||crate::history::gemini::valid(sid)||
            crate::structured::valid_id(sid))
    }
}
async fn execute(h:Hub,headers:HeaderMap,app:Option<&str>,mut b:V)->Reply{
    if !crate::sessions::local(&headers){return error(StatusCode::FORBIDDEN,"동작 검증은 허브 PC에서 실행하세요.")}
    if !validate(app,&mut b){return invalid()}
    let terms=if app.is_some()||b["scheduleRunId"].is_string(){vec![]}else{
        let Ok((rows,_))=h.host.display(&h.auth.token).await else{return failed()};
        rows
    };
    submit::execute(h,b,terms).await
}
pub(crate) use records::{app,session,read};
pub(crate) async fn run_app(State(h):State<Hub>,Path(id):Path<String>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    execute(h,headers,Some(&id),b).await
}
pub(crate) async fn run_session(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    execute(h,headers,None,b).await
}

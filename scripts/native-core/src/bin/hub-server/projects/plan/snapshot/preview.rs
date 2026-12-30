use super::*;
use axum::response::{Response,IntoResponse};
fn target(q:&Params)->Result<V>{
    let id=q.get("projectId").ok_or_else(invalid)?;
    let tid=q.get("taskId").ok_or_else(invalid)?;
    let run=q.get("run").ok_or_else(invalid)?;
    let name=q.get("path").ok_or_else(invalid)?;
    let p=leader::atomic::Project::read(id)?.p;
    if !rows(&p["tasks"]).iter().any(|t|t["id"]==*tid)||
        !rows(&p["fileRuns"]).iter().any(|r|r["id"]==*run&&r["taskId"]==*tid){
        return Err(fail(StatusCode::NOT_FOUND,"카드의 실행 기록을 찾을 수 없습니다."))
    }
    let (dir,_)=run_folder(&root()?,&p,&json!({"id":run,"phase":"finish"}))?;
    Ok(json!({"cwd":dir,"path":name,"raw":q.get("raw"),"download":q.get("download")}))
}
pub(in crate::projects::plan) async fn show(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Response{
    if !crate::sessions::local(&headers){return deny().into_response()}
    match tokio::task::spawn_blocking(move||target(&q)).await{
        Ok(Ok(v))=>crate::code::serve(h,"/api/code/preview",v,headers,false,false).await,
        Ok(Err(e))=>e.into_response(),
        _=>io().into_response()
    }
}

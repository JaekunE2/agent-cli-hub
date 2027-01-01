use super::*;
use axum::extract::{Path as Id,State};
use crate::{Hub,archive};
#[path="../../../scheduler/failure.rs"] mod failure;
mod view;
pub(super) mod logs;
pub(crate) use logs::scheduled_failure;
const FILE:&str="app-runs.json";

fn missing()->Fail{fail(Code::NOT_FOUND,"실행 기록을 찾을 수 없습니다.")}
pub(super) fn matches_app(r:&V,id:&str)->bool{
    r.is_object()&&r.get("appId").is_none_or(|v|v==id)
}
fn belongs(r:&V,id:&str)->bool{
    matches_app(r,id)&&!text(&r["runId"]).is_empty()
}
fn find(list:&[V],id:&str,run:&str)->Result<usize,Fail>{
    let mut matches=list.iter().enumerate().filter(|(_,r)|r["runId"]==run&&belongs(r,id));
    let (pos,_)=matches.next().ok_or_else(missing)?;
    if matches.next().is_some(){return Err(fail(Code::CONFLICT,"같은 ID의 실행 기록이 여러 개입니다."))}
    Ok(pos)
}
pub async fn list(h:HeaderMap,State(hub):State<Hub>,Id(id):Id<String>)->Reply{
    local(&h)?;
    view::read(hub,id,None).await
}
pub async fn detail(h:HeaderMap,State(hub):State<Hub>,Id((id,run)):Id<(String,String)>)->Reply{
    local(&h)?;
    view::read(hub,id,Some(run)).await
}
pub async fn remove(h:HeaderMap,Id((id,run)):Id<(String,String)>)->Reply{
    local(&h)?;
    spawn_blocking(move||{
        let _guard=writer()?;
        let (_,store)=disk::snapshot("apps.json")?;
        if rows(&store["apps"]).iter().filter(|a|a["id"]==id).count()!=1{return Err(missing())}
        // Only the history row changes. The shared store uses compare-and-replace.
        disk::write(FILE,move|db|{
            let list=db.get_mut(&id).and_then(V::as_array_mut).ok_or_else(missing)?;
            let pos=find(list,&id,&run)?;
            if !matches!(text(&list[pos]["status"]),"ok"|"error"|"cancelled"){
                return Err(fail(Code::CONFLICT,"실행 중이거나 상태를 확인할 수 없는 기록은 삭제할 수 없습니다."))
            }
            list.remove(pos);
            Ok(())
        })?;
        Ok(Json(json!({"ok":true})))
    }).await.map_err(|_|unavailable())?
}

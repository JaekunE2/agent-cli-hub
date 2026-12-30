use super::*;
use crate::launch::isolation;
pub(super) async fn apply(h:&Hub,q:Input,remote:bool)->Result<V>{
    let hold=sessions::erase::claim(&q.id).ok_or_else(stale)?;
    let (q,mut s)=spawn_blocking(move||Snapshot::get(&q).map(|s|(q,s))).await.map_err(|_|stale())??;
    if !matches!(s.src.agent,"codex"|"claude"|"agy")||!matches!(s.role.as_str(),"user"|"assistant"){
        return Err(stale())
    }
    if q.fields["workHandoff"]==true{work::attach(&q,&mut s).await?}
    if q.edit_source(){
        let (terms,_)=h.host.display(&h.auth.token).await.map_err(|_|stale())?;
        if terms.iter().any(|t|t["sessionId"]==q.id&&(t["exited"].is_null()||t["hibernation"]==true)){
            return Err(fail("실행 중인 원본은 수정할 수 없습니다. 분기해서 재실행을 선택하세요."))
        }
        if q.mode=="save"{
            return spawn_blocking(move||{
                if !s.unchanged(){return Err(stale())}
                let overlay=s.src.agent=="agy";
                if !overlay{edit::write(&s,&q)?;}
                records::edit(&s,&q,overlay).ok_or_else(stale)?;
                Ok(json!({"ok":true,"mode":"save"}))
            }).await.map_err(|_|stale())?
        }
        if s.src.agent!="claude"||s.role!="user"||s.index==0||q.target.as_deref().is_some_and(|a|a!="claude"){
            return Err(fail("Claude의 첫 요청 이후 작성한 사용자 메시지만 되감을 수 있습니다."))
        }
    }
    let work=if q.isolate{Some(isolation::branch(h,s.cwd.clone()).await?)}else{None};
    let cwd=work.as_ref().map(|w|w.cwd.to_string_lossy().to_string()).unwrap_or_else(||s.cwd.clone());
    let port=h.port;
    let rewind=q.mode=="rewind-edit";
    let plan=spawn_blocking(move||plan::prepare(q,s,cwd,port)).await.unwrap_or_else(|_|Err(stale()));
    let plan=match plan{Ok(v)=>v,Err(e)=>return Err(rollback(h,e,work).await)};
    if rewind{drop(hold)}
    dispatch::start(h,plan,work,remote).await
}

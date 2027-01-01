use super::*;
use crate::projects::options::candidates;

pub(super) async fn target(h:&Hub,b:&V,remote:bool)->Result<(V,V,V)>{
    let sid=text(&b["sessionId"]);
    let id=b["termId"].as_u64().map_or_else(||text(&b["termId"]).into(),|v|v.to_string());
    let (mut all,_)=h.host.display(&h.auth.token).await.map_err(|_|offline())?;
    if b["keepAccount"]==true{
        h.host.observe_models(&h.auth.token,&mut all);
        all=spawn_blocking(move||{crate::history::model::annotate(&mut all);all}).await.map_err(|_|offline())?;
    }
    let mut model_changed=false;
    let mut live=all.into_iter().filter(|r|r["sessionId"]==sid&&(r["exited"].is_null()||r["hibernation"]==true));
    let t=if let Some(row)=live.next(){
        if live.next().is_some()||!id.is_empty()&&row["id"]!=id||row["id"].as_str().is_none(){return Err(stale())}
        let t=host::inspect(h,text(&row["id"])).await?;
        model_changed=["model","effort"].iter().any(|k|row[*k].is_string()&&b[*k].is_string()&&b[*k]!=row[*k]);
        if t["sessionId"]!=sid||t["startedAt"]!=row["startedAt"]||t["operator"]==true||
            t["projectTask"].is_object()||t["appId"].is_string()||t["retiring"]==true{return Err(stale())}
        if t["turnActive"]==true||t["needsInput"]==true||t["queuedChatCount"]!=0||t["status"]=="busy"{
            return Err(skip("진행 중인 작업과 전송 대기 중인 입력을 보호했습니다. 완료 후 전환하세요."))
        }
        t
    }else{
        if !id.is_empty(){return Err(stale())}
        json!({"sessionId":sid})
    };
    if ["expectedStartedAt","startedAt"].iter().any(|k|b.get(*k).is_some_and(|v|*v!=t["startedAt"]))||
        b.get("expectedSessionId").is_some_and(|v|*v!=sid){return Err(stale())}
    if b["keepAccount"]==true{
        if id.is_empty()||t["id"]!=id||b["expectedSessionId"]!=sid||b["expectedStartedAt"]!=t["startedAt"]||
            t["startedAt"].is_null()||b["requestedAgent"]!=t["agent"]||!matches!(text(&t["agent"]),"claude"|"codex"|"agy"){
            return Err(stale())
        }
        let account=json!({"id":super::current(&t),"agent":t["agent"],"current":true});
        let (term,account,mut spec)=pick::selected(b,t,&account,&V::Null)?;
        if model_changed{spec["observedChange"]=true.into()}
        return Ok((term,account,spec))
    }
    let params=HashMap::from([("id".to_owned(),sid.to_owned()),("term".into(),text(&t["id"]).into())]);
    let (status,Json(mut out))=candidates::for_switch(h.clone(),params).await;
    if !status.is_success(){return Err((status,Json(out)))}
    if remote{
        out["accountPrefs"]=V::Null;
        if let Some(rows)=out["candidates"].as_array_mut(){
            for row in rows{
                row["relayId"]=crate::store::accounts::public_id(text(&row["agent"]),text(&row["id"])).into();
            }
        }
    }
    pick::choose(b,t,out)
}
mod pick;

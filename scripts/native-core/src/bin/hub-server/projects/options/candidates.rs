use super::*;
mod rank;
mod google;
use crate::{Hub,store::accounts,history};
use axum::extract::State;
pub(crate) async fn get(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !sessions::local(&headers){return deny((StatusCode::FORBIDDEN,"로컬 허브에서만 사용할 수 있습니다."))}
    read(h,q,false).await
}
pub(crate) async fn read(h:Hub,q:Params,remote:bool)->Reply{
    crate::dashboard::warm_accounts(&h).await;
    load(h,q,remote,true).await
}
pub(crate) async fn for_switch(h:Hub,q:Params)->Reply{load(h,q,false,false).await}
async fn load(h:Hub,q:Params,remote:bool,display:bool)->Reply{
    let sid=q.get("id").cloned().unwrap_or_default();
    let tid=q.get("term").cloned().unwrap_or_default();
    let term=if !tid.is_empty()||!sid.is_empty(){
        let Ok((rows,_))=h.host.display(&h.auth.token).await else{return deny(IO)};
        rows.into_iter().find(|t|if !tid.is_empty(){t["id"]==tid}else{t["sessionId"]==sid})
    }else{None};
    let t=term.unwrap_or_default();
    if !sid.is_empty()&&t.is_object()&&t["sessionId"]!=sid{return deny((StatusCode::CONFLICT,"세션 상태가 변경되었습니다."))}
    let active=t.is_object()&&t["exited"].is_null();
    tokio::task::spawn_blocking(move||{
        let mut agent=s(&t["agent"]);
        if agent.is_empty(){
            agent=if history::files::valid(&sid)&&history::policy::read().is_some_and(|p|!p.hidden.contains(&sid)){
                history::catalog::lookup(&sid).map_or("claude",|s|s.agent)
            }else{"claude"};
        }
        let mut rows=match accounts::candidates(){Ok(v)=>v,Err(err)=>return err};
        let known=rank::apply(&mut rows,agent,&t,active,&h.dashboard);
        if display{
            if h.dashboard.agy{google::add(&mut rows,agent,&t,active)}
            quota::unique(&mut rows);
            rows.sort_by_key(|r|r["agent"]!=agent);
        }
        if remote{
            for row in &mut rows{
                if row["googleLogin"]!=true{row["id"]=accounts::public_id(s(&row["agent"]),s(&row["id"])).into()}
            }
        }
        let mut body=json!({"candidates":rows,"sourceAgent":agent,"live":active,"fresh":active&&sid.is_empty(),
            "busy":t["status"]=="busy","where":t["id"].as_str().map(|v|format!("t:{v}")),
            "stale":!known,"usageAvailable":known});
        if !remote{if let Ok(v)=prefs::read(None){body["accountPrefs"]=v}}
        (StatusCode::OK,Json(body))
    }).await.unwrap_or_else(|_|deny(IO))
}

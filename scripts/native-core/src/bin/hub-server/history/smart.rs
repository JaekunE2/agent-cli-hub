use super::{catalog,files,index,policy,V,json,Query,Json,Reply,StatusCode,Params};
use crate::Hub;
use axum::extract::State;
mod book;
pub(crate) mod agy;
mod owner;
mod receipt;
mod dispatch;
mod live;
mod stream;
mod limit;
mod tracker;
mod rule;
pub(crate) use rule::terminal;
pub(crate) use rule::forget as reset_rule;
pub(crate) use tracker::Tracker;
pub(super) mod prompt;
pub(crate) fn instruction(id:&str)->String{prompt::full(id,false)}
pub(crate) use book::forget;
pub(crate) fn dismiss(h:&Hub,id:&str,source:&str){
    let Some(book)=book::read(id,None,h).filter(|b|b["enabled"]==true)else{return};
    let now=crate::usage::millis();
    if let Some(mut report)=super::goal::Report::resume(&book,source,now){
        report.finish("","stopped",now);
        book::record(h,id,&report.snapshot(now));
    }
}
pub(super) fn initialize(id:&str,h:&Hub,term:&str,started:u64)->bool{book::initialize(id,h,term,started).is_some()}
pub(crate) fn enabled(h:&Hub,id:&str)->bool{
    files::valid(id)&&book::read(id,None,h).is_some_and(|v|v["enabled"]==true)
}
mod view;
mod merge;
pub async fn get(State(h):State<Hub>,Query(q):Query<Params>)->impl axum::response::IntoResponse{
    ([("cache-control","private, no-store")],run(h,json!(q),false).await)
}
pub async fn set(State(h):State<Hub>,Json(q):Json<V>)->impl axum::response::IntoResponse{
    ([("cache-control","private, no-store")],run(h,q,true).await)
}
fn scalar(v:&V)->Option<String>{
    v.as_str().map(str::to_owned).or_else(||v.as_u64().map(|n|n.to_string()))
}
enum Target{Bound(String,V),Fresh(V)}
async fn target(h:&Hub,q:&V,change:Option<bool>)->Option<Target>{
    let sid=q["sessionId"].as_str();
    if q.get("termId").is_none(){return Some(Target::Bound(sid?.into(),V::Null))}
    let tid=scalar(&q["termId"])?;
    let (rows,_)=h.host.display(&h.auth.token).await.ok()?;
    let t=rows.iter().find(|t|scalar(&t["id"]).as_ref()==Some(&tid))?;
    if !matches!(t["agent"].as_str(),Some("codex"|"claude"|"agy"|"cursor"))||["operator","projectTask","projectMerge","appId","research"].iter()
        .any(|k|[&t[*k],&t["meta"][*k]].iter().any(|v|v.as_bool()==Some(true)||v.as_str().is_some_and(|s|!s.is_empty())||v.is_object())){return None}
    if owner::shadow(t,&rows,crate::usage::millis()){return None}
    let mut matched_start=false;
    for stamp in [q.get("startedAt"),q.get("expectedStartedAt")].into_iter().flatten(){
        if scalar(stamp)?!=scalar(&t["startedAt"])?{return None}
        matched_start=true;
    }
    if t["sessionId"].is_null()&&sid.is_none()&&matched_start{
        let mut data=super::bind::pending(h,&tid,t,change).await?;
        dispatch::apply(&mut data,t,crate::usage::millis());
        return Some(Target::Fresh(data))
    }
    let key=t["sessionId"].as_str()?;
    if sid.is_some_and(|s|s!=key){return None}
    Some(Target::Bound(key.into(),t.clone()))
}
pub async fn run(h:Hub,q:V,writing:bool)->Reply{
    let disabled=||if writing{(StatusCode::CONFLICT,Json(json!({"error":"일반 세션에서 다시 시도하세요."})))}
        else{(StatusCode::OK,Json(json!({"available":false})))};
    let change=q["enabled"].as_bool().filter(|_|writing);
    if writing&&change.is_none(){return (StatusCode::BAD_REQUEST,Json(json!({"error":"SMART 설정을 확인하세요."})))}
    let (id,t)=match target(&h,&q,change).await{
        Some(Target::Fresh(data))=>return (StatusCode::OK,Json(data)),
        Some(Target::Bound(id,t)) if files::valid(&id)||crate::structured::valid_id(&id)=>(id,t),
        _=>return disabled()
    };
    let owner=h.clone();
    let terminal=t.clone();
    let result=tokio::task::spawn_blocking(move||{
        let policy=policy::read()?;
        if policy.hidden.contains(&id)||policy.owners.contains_key(&id){return None}
        if crate::structured::valid_id(&id){
            if policy::load("config.json")?["operator"]["apiChatId"]==id||!crate::structured::visible(&id){return None}
            return Some((view::summary(&id,book::read(&id,change,&h)?,None,0),None))
        }
        let src=catalog::lookup(&id)?;
        if !super::reader::smart_ready(&src)?{return None}
        let mut saved=book::read(&id,change,&h)?;
        if saved["enabled"]!=true{reset_rule(&id)}
        let (goal,rev)=if saved["enabled"]==true{
            let store=index::get(&src)?;
            let mut idx=store.lock().ok()?;
            let (reader,stamp,created)=idx.refresh(&src)?;
            super::changes::opened(&src,(reader.len(),stamp,created));
            let goal=&idx.info.goal;
            rule::observe(&id,src.agent,goal.acknowledged());
            if !goal.earlier().is_empty(){
                let rows=saved["recent"].as_array_mut()?;
                for old in goal.earlier(){
                    merge::earlier::append(rows,old)
                }
                rows.sort_by_key(|r|std::cmp::Reverse(r["startedAt"].as_i64().unwrap_or(0)));
                limit::trim(&mut saved);
            }
            let can_settle=idx.complete()&&idx.info.work.as_ref().is_some_and(|w|w.no_tools());
            let row=if can_settle{goal.live_view(&id,&t,crate::usage::millis())}else{goal.view(&id)};
            (row,goal.revision())
        }else{(None,0)};
        let key=receipt::source(&saved,&t);
        let mut out=view::summary(&id,saved,goal,rev);
        dispatch::apply(&mut out,&t,crate::usage::millis());
        live::apply(&mut out,&t);
        Some((out,key))
    }).await.ok().flatten();
    let Some((mut out,key))=result else{return disabled()};
    if let Some(key)=key{receipt::reconcile(&owner,&terminal,&key,&mut out).await}
    (StatusCode::OK,Json(out))
}

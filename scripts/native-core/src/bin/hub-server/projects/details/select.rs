use super::*;
type Result=std::result::Result<V,Reply>;
pub(super) fn get(op:&str,p:&V,link:&V,q:&Params,task:&str,relay:bool,terms:&[V],hidden:&V,token:&str)->Result{
    let hidden=links::hidden(hidden).ok_or_else(failed)?;
    let public=|chat:&V|!chat["sessionId"].as_str().is_some_and(|sid|hidden.contains(sid));
    match op{
        "version-summary"|"version-results"|"file-snapshots"=>return crate::projects::plan::snapshot::read(op,p,link,q,relay,token),
        "version-release"=>return crate::projects::plan::snapshot::release_state(p,q,relay),
        "leader"=>return Ok(leader::load(p,link,q,relay,&hidden,token,terms)),
        "task-chat-status"=>{
            let mut states=vec![];
            for t in rows(&p["tasks"]){
                for chat in rows(&link["subChats"][text(&t["id"])]).iter().filter(|c|public(c)){
                    if let Some(state)=chats::status(p,t,chat){states.push(state)}
                }
            }
            return Ok(json!({"states":states}))
        }
        _=>{}
    }
    let t=rows(&p["tasks"]).iter().find(|t|t["id"]==task).ok_or_else(missing)?;
    match op{
        "task-chat"=>{
            let visible=rows(&link["subChats"][task]).iter().filter(|c|public(c)).collect::<Vec<_>>();
            chats::load(visible,link,task,q,relay,token).ok_or_else(failed)
        }
        "behavior-verification"=>verification::load(p,t,relay).ok_or_else(failed),
        "task-result"=>activity::result(p,t,relay,q,link,&hidden,token).ok_or_else(failed),
        "task-reply" if q.contains_key("requestId")=>{
            let id=activity::session(t,link,&hidden).ok_or_else(missing)?;
            Ok(crate::projects::edit::run::changes::read(p,t,id,q,token)
                .unwrap_or_else(||json!({"state":"unavailable"})))
        }
        "task-reply" if t["lastRun"]["apiChatId"].is_string()=>reply::structured::view(p,t,link,&hidden,token).ok_or_else(missing),
        "task-reply"=>Ok(activity::reply(p,t,terms,&hidden,link,q)),
        _=>Err(missing())
    }
}

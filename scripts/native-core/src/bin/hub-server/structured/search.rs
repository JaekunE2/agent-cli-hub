use super::*;
use crate::history::{files::{self,Source},catalog,policy,reader::Reader,parse::Info};
use std::{collections::{HashSet,VecDeque},time::{Instant,SystemTime}};
mod query;
pub(crate) mod project;
mod index;
mod select;
mod sources;
mod order;
mod screens;
use query::Filter;

pub async fn get(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply {
    if !crate::sessions::local(&headers) || !headers.contains_key("host"){
        return (Code::FORBIDDEN,Json(json!({"error":"허브 PC에서 대화 기록을 검색하세요."})))
    }
    let start=Instant::now();
    let (sessions,windows)=tokio::join!(find(q.clone(),h.auth.token.clone()),screens::find(&h,&q));
    match sessions {
        Ok(mut v)=>{
            v["screens"]=V::Array(windows.0);
            if !windows.1{v["screensPartial"]=true.into()}
            v["ms"]=json!(start.elapsed().as_millis());
            (Code::OK,Json(v))
        },
        Err((code,msg))=>(code,Json(json!({"error":msg}))),
    }
}

pub async fn find(q:Params,token:String)->Result<V>{
    static ACCESS:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(1);
    let permit=tokio::time::timeout(Duration::from_millis(450),ACCESS.acquire()).await
        .map_err(|_|(Code::TOO_MANY_REQUESTS,"검색 중입니다. 잠시 후 다시 시도하세요."))?.map_err(|_|IO)?;
    spawn_blocking(move||{
        let _permit=permit;
        let at=Instant::now();
        let f=Filter::parse(&q)?;
        if f.terms.is_empty() && f.pattern.is_none(){
            return Ok(json!({"sessions":[],"screens":[],"ready":true,"ms":0}))
        }
        let rules=policy::read().ok_or(IO)?;
        let archived=policy::archived().ok_or(IO)?;
        let list=sources::collect(&rules,&archived,&f)?;
        let (list,order,start)=order::page(list,&q)?;
        let amount=q.get("batch").and_then(|s|s.parse::<usize>().ok()).unwrap_or(512).clamp(1,512);
        let index::Page{mut hits,done,offset,truncated,skipped,reused}=index::query(&list,&rules,&f,&token,at,start,amount)?;
        // Recheck visibility after any filesystem work.
        let hidden=policy::read().ok_or(IO)?.hidden;
        let archived=policy::archived().ok_or(IO)?;
        hits.retain(|r|!hidden.contains(text(&r["sessionId"]))&&!archived.contains(text(&r["sessionId"])));
        hits.sort_by_key(|r|r["idMatch"]!=true);
        hits.truncate(60);
        Ok(json!({"sessions":hits,"screens":[],"ms":at.elapsed().as_millis(),"ready":done>=list.len(),
            "progress":{"order":order,"done":done,"total":list.len(),"offset":offset,"truncated":truncated,"skipped":skipped,"reused":reused,
                "cursor":(done<list.len()).then_some(done)}}))
    }).await.map_err(|_|IO)?
}

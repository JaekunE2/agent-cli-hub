use super::*;
use axum::routing::post;
use runtime::Job;
mod history;
mod jobs;
pub(crate) use jobs::add_direct_status;
pub(crate) use history::attach_direct;
mod request;
mod resolve;
mod socket;
mod feed;
mod review;
pub(crate) use review::cooperate;
mod meeting;
mod workflow;
pub(crate) use meeting::meeting;

fn reply(res: Result<V>) -> Reply {
    match res {
        Ok(v) => (Code::OK,Json(v)),
        Err((code,msg)) => (code,Json(json!({"ok":false,"error":msg}))),
    }
}
fn local(headers:&HeaderMap) -> Result<()> {
    if !headers.contains_key("host") || !crate::sessions::local(headers) {return Err(cli::DENIED)}
    Ok(())
}

pub fn routes() -> Router<Hub> {
    Router::new()
        .route("/api/transcript/direct-calls",get(history::get).post(history::post))
        .route("/api/transcript/sidechat/status",get(|headers:HeaderMap,Query(q):Query<Params>|async move {
            reply(local(&headers).and_then(|_|jobs::find(q.get("jobId").map_or("",String::as_str))?.view()))
        }))
        .route("/api/transcript/sidechat/cancel",post(|headers:HeaderMap,Json(b):Json<V>|async move {
            reply(local(&headers).and_then(|_|{
                let call=jobs::find(text(&b["jobId"]))?;
                if call.running() {call.job.stop()?;}
                Ok(json!({"ok":true,"jobId":b["jobId"]}))
            }))
        }))
        .route("/ws/sidechat",get(socket::open))
}

pub(crate) use feed::sidechat;

async fn submit(h: Hub,headers: HeaderMap,b: V) -> Reply {
    if let Err(e)=local(&headers) {return reply(Err(e))}
    let stream=b["stream"]==true;
    let guard=match crate::lifecycle::reserve_sidechat(&b) {
        Some(g)=>g,None=>return reply(Err(CONFLICT)),
    };
    let delegated=b["caller"]=="ai" || b["cooperation"]==true;
    let b=if delegated{
        match crate::dashboard::home::delegation::authorize(&h,&b).await{
            Ok(v)=>v,Err(status)=>return reply(Err((status,"검토 권한과 원래 세션을 확인하세요."))),
        }
    }else{b};
    let token=h.auth.token.clone();
    let Some(work_guard)=crate::activity::begin(&h,"직접 호출·협업")else{return reply(Err(IO))};
    let (tx,rx)=tokio::sync::oneshot::channel();
    let task=tokio::spawn(async move{
        let _lease=work_guard;
        let _guard=guard;
        request::check(&b)?;
        let mut b=b;
        let target=resolve::select(&mut b).await?;
        let plan=review::begin(&h,&b).await?;
        let call=match spawn_blocking(move||request::prepare(b,&token,target,delegated)).await.unwrap_or(Err(IO)){
            Ok(c)=>c,Err(err)=>{
                if let Some(plan)=plan{plan.complete(h,None).await}
                return Err(err)
            }
        };
        history::publish(&h,&call.view()?);
        crate::events::publish(&h.bus,"overview",&json!({}));
        let _=tx.send(call.clone());
        jobs::run(h.clone(),&call).await;
        if let Some(plan)=plan{plan.complete(h,call.view().ok()).await}
        call.view()
    });
    if stream {
        if let Ok(call)=rx.await {
            let mut result=reply(call.view());
            if result.0==Code::OK {result.0=Code::ACCEPTED;result.1.0["transport"]=json!("socket")}
            return result
        }
    }
    reply(task.await.unwrap_or(Err(IO)))
}

pub(crate) async fn record_review(h:&Hub,row:V)->Result<()>{
    let item=row.clone();
    spawn_blocking(move||history::save(item,true)).await.map_err(|_|IO)??;
    history::publish(h,&row);
    Ok(())
}

use super::*;

fn request(item:&V,port:u16)->Option<V>{
    let t=&item["target"];
    target::standalone(item).ok()?;
    target::check_folder(t).ok()?;
    target::context(t,true).ok()?;
    let mut b=json!({"kind":t["cli"],"cwd":t["cwd"],"account":t["accountId"],
        "title":format!("예약 · {}",item["name"].as_str()?)});
    for k in ["model","effort"]{if t[k].is_string(){b[k]=t[k].clone()}}
    crate::launch::project(b,false,port).ok()
}

pub(super) async fn start(h:Hub,item:V,run:String,text:String,at:i64)->Result<Reply>{
    let port=h.port;
    let limit=item["timeoutSec"].as_i64().unwrap_or(900).clamp(30,3600)*1000;
    let ready=tokio::task::spawn_blocking(move||request(&item,port)).await.ok().flatten();
    let event=if let Some(mut body)=ready.filter(|_|now()<at+limit&&!*h.stop.borrow()){
        body["scheduleStart"]=json!({"runId":run,"prompt":text,"expiresAt":at+limit});
        match crate::launch::start_pty(&h,body).await{
            Ok(t) if t["queued"]==true=>json!({"spawned":true,"termId":t["id"],"sessionId":t["sessionId"],
                "termStartedAt":t["startedAt"],"termPid":t["pid"]}),
            Err((_,Json(e))) if e["delivery"]=="not-sent"=>json!({"refused":true}),
            _=>V::Null,
        }
    }else{json!({"refused":true})};
    let result=reconcile::update(&h,run.into(),event).await;
    recover(h);
    result
}


use super::*;
use tokio::net::windows::named_pipe::{ClientOptions,ServerOptions,NamedPipeServer};
use crate::schedule::storage::digest;
mod verify;
fn name(port:u16)->String{format!(r"\\.\pipe\ach-hook-local-{port}")}

pub(in crate::sessions::hooks) async fn signal(e:&V){
    let Some(port)=std::env::var("ACH_HOOK_PORT").ok().and_then(|s|s.parse().ok())else{return};
    let Ok(write)=ClientOptions::new().read(false).open(name(port))else{return};
    let sid=text(&e["sessionId"]);
    let file=if sid.is_empty(){format!("term-{}",text(&e["termId"]))}else{format!("sid-{sid}")};
    let payload=format!("{file} {}",digest(e.to_string().as_bytes()));
    if matches!(timeout(Duration::from_millis(120),write.writable()).await,Ok(Ok(()))){
        let _=write.try_write(payload.as_bytes());
    }
}

pub(crate) fn start(h:Hub){
    let mut stop=h.stop.subscribe();
    let pipe=|first|ServerOptions::new().access_outbound(false).reject_remote_clients(true)
        .first_pipe_instance(first).create(name(h.port));
    let Ok(mut server)=pipe(true)else{return};
    tokio::spawn(async move{
        while !*stop.borrow(){
            tokio::select!{
                _=stop.changed()=>return,
                link=server.connect()=>if link.is_err(){return}
            }
            let next=ServerOptions::new().access_outbound(false).reject_remote_clients(true).create(name(h.port));
            let Ok(next)=next else{return};
            let active=std::mem::replace(&mut server,next);
            if EVENTS.receiver_count()>0{
                let _=timeout(Duration::from_millis(600),read(&h,active)).await;
            }
        }
    });
}
async fn read(h:&Hub,server:NamedPipeServer)->Option<()>{
    let mut buf=[0;256];
    server.readable().await.ok()?;
    let n=server.try_read(&mut buf).ok()?;
    let task=std::str::from_utf8(&buf[..n]).ok()?.to_owned();
    let v=spawn_blocking(move||verify::stored(&task)).await.ok()??;
    let (terms,_)=h.host.display(&h.auth.token).await.ok()?;
    let t=terms.iter().find(|t|t["id"]==v["termId"]&&t["exited"].is_null()&&
        t["startedAt"].as_i64().is_some_and(|at|at<=v["ts"].as_i64().unwrap_or(0)))?;
    verify::publish(h,&v,t).await
}


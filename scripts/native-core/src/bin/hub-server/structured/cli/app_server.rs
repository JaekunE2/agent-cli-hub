use super::*;
use std::{io::Write,process::{Stdio,ChildStdin},sync::mpsc,time::Instant};
pub(super) mod pipe;
mod turn;
mod output;

const BROKEN:Fail=(Code::BAD_GATEWAY,"Codex 응답이 중단됐습니다. 이미 보낸 요청은 재전송하지 않습니다.");
const STOP:Fail=(Code::CONFLICT,"요청을 중단했습니다.");

pub async fn attempt(h:&Hub,job:Arc<runtime::Job>,doc:V,token:String)->Result<bool> {
    let port=h.port;
    let shutdown=h.stop.subscribe();
    static SLOTS:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    let permit=SLOTS.try_acquire().map_err(|_|CONFLICT)?;
    spawn_blocking(move||{
        let stop=job.cancel();
        if *stop.borrow() || *shutdown.borrow() {return Err(STOP)}
        let prompt=invoke::prompt(&doc,&token,false)?;
        let Some(mut pipe)=pipe::open(port,text(&doc["account"]),permit) else{return Ok(false)};
        let opened=handshake(&mut pipe,&doc,&stop,&shutdown);
        if *stop.borrow() || *shutdown.borrow(){return Err(STOP)}
        let thread=match opened{
            Ok(v)=>v,Err(e) if e==BROKEN=>return Ok(false),Err(e)=>return Err(e),
        };
        // No retry after submitting the turn, even when acknowledgement was interrupted.
        turn::run(&mut pipe,&job,&doc,&token,&thread,&prompt,&shutdown)?;
        Ok(true)
    }).await.map_err(|_| IO)?
}

fn handshake(io:&mut pipe::Pipe,d:&V,stop:&watch::Receiver<bool>,shutdown:&watch::Receiver<bool>)->Result<String> {
    let deadline=Instant::now()+Duration::from_secs(8);
    let init=io.request(1,"initialize",json!({"clientInfo":{
        "name":"agent_cli_hub","version":"1.0.0"}}),deadline,stop,shutdown,BROKEN)?;
    if !init.is_object() || *stop.borrow() || *shutdown.borrow(){return Err(BROKEN)}
    io.send(json!({"method":"initialized","params":{}}))?;
    let mut start=json!({"cwd":&io.cwd,"ephemeral":true,"sandbox":"read-only","approvalPolicy":"never"});
    if !text(&d["model"]).is_empty(){start["model"]=d["model"].clone()}
    let v=io.request(2,"thread/start",start,deadline,stop,shutdown,BROKEN)?;
    v["thread"]["id"].as_str().filter(|s|!s.is_empty()).map(String::from).ok_or(BROKEN)
}

use super::*;
use std::{io::{Seek,Write},sync::mpsc,time::Instant};
mod output;
const BROKEN:Fail=(Code::BAD_GATEWAY,"Claude 응답이 중단됐습니다. 실행 파일과 계정을 확인하세요.");
const STOP:Fail=(Code::CONFLICT,"요청을 중단했습니다.");

fn command(port:u16,doc:&V,body:&str)->Result<(std::process::Command,tempfile::TempDir)>{
    let id=text(&doc["account"]);
    let account=if id=="api"{"default"}else{id};
    let mut valid=json!({"agent":"claude"});
    options(&mut valid,doc)?;
    let (mut cmd,cwd)=worker::command(port,"claude",account,json!([
        "--print","--output-format","stream-json","--verbose","--include-partial-messages",
        "--no-session-persistence","--permission-mode","plan","--strict-mcp-config","--tools","",
        "--disable-slash-commands"
    ])).ok_or(BROKEN)?;
    if id=="api"{
        let key=std::env::var_os("ANTHROPIC_API_KEY").filter(|s|!s.is_empty()).ok_or(ACCOUNT)?;
        cmd.env_remove("CLAUDE_CODE_OAUTH_TOKEN").env("ANTHROPIC_API_KEY",key);
    }
    for (field,flag) in [("model","--model"),("effort","--effort")]{
        let value=text(&valid[field]);
        if !value.is_empty(){cmd.args([flag,value]);}
    }
    let mut stdin=tempfile::tempfile().map_err(|_|IO)?;
    stdin.write_all(body.as_bytes()).and_then(|_|stdin.rewind()).map_err(|_|IO)?;
    cmd.stdin(stdin);
    Ok((cmd,cwd))
}

pub async fn reply(h:&Hub,job:Arc<runtime::Job>,doc:V,token:String)->Result<()>{
    static SLOTS:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    let permit=SLOTS.try_acquire().map_err(|_|CONFLICT)?;
    let port=h.port;
    let shutdown=h.stop.subscribe();
    spawn_blocking(move||{
        let stop=job.cancel();
        let prompt=invoke::prompt(&doc,&token,false)?;
        let (mut cmd,cwd)=command(port,&doc,&prompt)?;
        if *stop.borrow() || *shutdown.borrow(){return Err(STOP)}
        let child=cmd.spawn().map_err(|_|BROKEN)?;
        let rx=worker::events(child,cwd,permit).ok_or(BROKEN)?;
        let mut output=output::Reply::default();
        let deadline=Instant::now()+Duration::from_secs(120);
        while Instant::now()<deadline{
            if *stop.borrow() || *shutdown.borrow(){return Err(STOP)}
            match rx.recv_timeout(Duration::from_millis(100)){
                Ok(v)=>if output.accept(&v,&job,&token)?{return Ok(())},
                Err(mpsc::RecvTimeoutError::Timeout)=>continue,
                Err(_)=>break,
            }
        }
        Err(BROKEN)
    }).await.map_err(|_|IO)?
}

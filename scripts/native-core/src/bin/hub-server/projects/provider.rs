use super::*;
use std::{io::{Write,Seek},process::{Command,Stdio},time::{Duration,Instant}};
mod args;
mod parse;
mod execute;
mod choice;
use std::sync::atomic::{AtomicBool,Ordering};
fn failed()->Reply{
    (StatusCode::CONFLICT,Json(json!({"code":"AI_SELECTION_FAILED","delivery":"not-sent",
        "error":"선택한 CLI가 유효한 계획을 반환하지 않았습니다. 계정과 모델 설정을 확인하세요."})))
}
pub(crate) fn ask(agent:&str,account:&str,body:&str,schema:V,port:u16)->Result<V,Reply>{
    run(&json!({"agent":agent,"account":account}),body,schema,port,&AtomicBool::new(false),45)
}
pub(crate) fn run(target:&V,body:&str,schema:V,port:u16,cancel:&AtomicBool,timeout:u64)->Result<V,Reply>{
    let selected=target["agent"].as_str().ok_or_else(failed)?;
    if !matches!(selected,"codex"|"claude"|"agy"|"cursor"|"claude-api"){return Err(failed())}
    let agent=if selected=="claude-api"{"claude"}else{selected};
    let account=target["account"].as_str().unwrap_or("");
    if cancel.load(Ordering::Relaxed){return Err(failed())}
    static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
    let _permit=LIMIT.try_acquire().map_err(|_|(StatusCode::TOO_MANY_REQUESTS,
        Json(json!({"error":"다른 모델 선택을 처리 중입니다. 잠시 후 다시 시도하세요.","delivery":"not-sent"}))))?;
    let env=crate::launch::child_env("",agent,account,port)?;
    let exe=crate::store::link::resolve(agent,json!([]))?;
    let folder=tempfile::Builder::new().prefix("hub-select-").tempdir().map_err(|_|failed())?;
    let cwd=folder.path();
    let mut cmd=args::build(&exe,agent,&env,body,&schema,cwd).ok_or_else(failed)?;
    choice::apply(&mut cmd,target).ok_or_else(failed)?;
    if cancel.load(Ordering::Relaxed){return Err(failed())}
    execute::wait(&mut cmd,cancel,timeout)?;
    let name=if agent=="codex"{"output.json"}else{"stdout.json"};
    let bytes=crate::library::files::read(&cwd.join(name),512*1024).ok().flatten().ok_or_else(failed)?;
    parse::output(&bytes,&schema).ok_or_else(failed)
}

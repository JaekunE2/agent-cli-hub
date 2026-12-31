use super::*;
#[cfg(windows)]
fn verified(pty:u32,pid:u64,node:u64)->bool{
    use std::{os::windows::process::CommandExt,process::Command,path::PathBuf};
    let Some(root)=std::env::var_os("SystemRoot")else{return false};
    Command::new(PathBuf::from(root).join("System32/WindowsPowerShell/v1.0/powershell.exe"))
        .args(["-NoProfile","-NonInteractive","-Command",include_str!("companion.ps1")])
        .env("HUB_AGY_PID",pid.to_string()).env("HUB_NODE_PID",node.to_string())
        .env("HUB_PTY_PID",pty.to_string()).creation_flags(0x08000000)
        .output().is_ok_and(|v|v.status.success())
}
#[cfg(not(windows))]
fn verified(_:u32,_:u64,_:u64)->bool{false}
fn allowed(t:&V,b:&V)->bool{
    t["agent"]=="agy"&&t["status"]=="idle"&&t["exited"].is_null()&&
    b["startedAt"]==t["startedAt"]&&b["expectedSessionId"]==t["sessionId"]&&
    crate::schedule::input::uuid(text(&t["sessionId"]))&&b.get("deleteSessionId").is_none()&&
    t["queuedChatCount"]==0&&["operator","projectTask","remoteRun","research","appSession",
        "projectMerge","needsInput","turnActive","startupBlock","restoring","dispatchPending",
        "directBusy","startupHandling","hasInitialPrompt","linkedTerm"].iter()
        .all(|k|t[*k].is_null()||t[*k]==false)
}
pub(super) async fn exit(h:&Hub,id:&str,t:&V,b:&V)->Result<()>{
    let blocked=||skip("세션 상태 또는 연결된 작업이 바뀌어 종료하지 않았습니다.");
    if !allowed(t,b){return Err(blocked())}
    let rows=host::call(h,id,"children",t,&V::Null,false).await?;
    let children=rows["children"].as_array().ok_or_else(blocked)?;
    if children.len()!=1||children[0]["name"]!="node.exe"{return Err(blocked())}
    let node=children[0]["pid"].as_u64().ok_or_else(blocked)?;
    let pid=t["pid"].as_u64().ok_or_else(blocked)?;
    let pty=h.host.pid;
    if !spawn_blocking(move||verified(pty,pid,node)).await.unwrap_or(false)||
        host::call(h,id,"children",t,&V::Null,false).await?!=rows{return Err(blocked())}
    let packet=json!({"op":"send","request":{"id":id,"expectedStartedAt":t["startedAt"],
        "expectedSessionId":t["sessionId"],"text":"/exit","nativeSlash":true,
        "waitForReady":true,"submit":true,"queueIfBusy":false}});
    let url=format!("http://127.0.0.1:{}/chat-input",h.host.port);
    let r=h.host.client.post(url).header("x-token",&h.auth.token).json(&packet)
        .send().await.map_err(|_|offline())?;
    if !r.status().is_success()||r.json::<V>().await.map_err(|_|offline())?["ok"]!=true{return Err(blocked())}
    Ok(())
}

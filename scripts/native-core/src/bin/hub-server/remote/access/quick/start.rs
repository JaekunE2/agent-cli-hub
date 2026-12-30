use super::*;
fn executable()->Result<PathBuf>{
    #[cfg(windows)]
    let dirs=[("USERPROFILE",".agent-cli-hub/bin/cloudflared.exe"),("ProgramFiles","cloudflared/cloudflared.exe"),
        ("ProgramFiles(x86)","cloudflared/cloudflared.exe")];
    #[cfg(not(windows))]
    let dirs=[("HOME",".agent-cli-hub/bin/cloudflared"),("HOME","/usr/local/bin/cloudflared"),("HOME","/usr/bin/cloudflared")];
    dirs.iter().filter_map(|(key,name)|std::env::var_os(key).map(|v|PathBuf::from(v).join(name)))
        .find(|p|trusted(p)).ok_or((Code::SERVICE_UNAVAILABLE,"cloudflared 설치가 필요합니다."))
}
pub(super) fn launch(h:Hub,b:&V,listener:TcpListener)->Result<()>{
    let mut state=CURRENT.lock().unwrap();
    let minutes=if b["action"]=="reconnect"{
        let t=state.as_ref().ok_or(CHANGED)?;
        let a=t.g.auth.lock().unwrap();
        if t.g.stopped()||!a.ready||a.origin!=text(&b["url"]){return Err(CHANGED)}
        t.minutes
    }else{
        if state.as_ref().is_some_and(|t|!t.g.stopped()){return Err(CHANGED)}
        b["minutes"].as_u64().filter(|v|matches!(v,0|10|30|60)).ok_or(BAD)?
    };
    let path=executable()?;
    let port=listener.local_addr().map_err(|_|IO)?.port();
    let g=Gate::new(h,Mode::Quick,String::new())?;
    if let Some(t)=state.take(){t.g.shutdown()}
    g.serve(listener);
    *state=Some(Tunnel{g:g.clone(),minutes});
    let (tx,rx)=tokio::sync::oneshot::channel();
    let worker=g.clone();
    tokio::task::spawn_blocking(move||child::run(worker,path,port,tx));
    tokio::spawn(async move{
        if let Ok(url)=rx.await{probe::run(g,url,minutes).await}
    });
    Ok(())
}

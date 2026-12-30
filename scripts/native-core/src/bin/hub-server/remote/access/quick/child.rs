use super::*;
mod log;
type Sender=tokio::sync::oneshot::Sender<String>;
const CLOSED:&str="Cloudflare 연결이 종료되었습니다. 네트워크와 터널 설정을 확인하세요.";
pub(super) fn run(g:Arc<Gate>,path:PathBuf,port:u16,notify:Sender){
    let mut notify=Some(notify);
    for attempt in 0..=3{
        if g.stopped(){return}
        let mut cmd=Command::new(&path);
        ssh::run::isolate(&mut cmd);
        cmd.env_remove("SSH_AUTH_SOCK").args(["tunnel","--no-autoupdate","--url",&format!("http://127.0.0.1:{port}")])
            .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped());
        g.auth.lock().unwrap().retry_at=None;
        let Ok(mut p)=cmd.spawn()else{return fail(&g,CLOSED)};
        let report=log::reader(p.stderr.take().unwrap());
        let start=Instant::now();
        loop{
            if g.stopped()||notify.is_some()&&start.elapsed()>=Duration::from_secs(45){
                // This handle was created above and never looked up by process name or port.
                if p.kill().is_ok(){let _=p.wait();}
                return fail(&g,"Cloudflare 연결 확인 시간이 초과되었습니다.")
            }
            if !matches!(p.try_wait(),Ok(None)){
                if notify.is_some()&&report.limited(){break}
                return fail(&g,CLOSED)
            }
            if notify.is_some(){
                if let Some(url)=report.url(){let _=notify.take().unwrap().send(url);}
            }
            std::thread::sleep(Duration::from_millis(if notify.is_none(){300}else{80}));
        }
        if attempt==3{return fail(&g,"주소 요청 제한이 계속됩니다. 잠시 후 다시 연결하세요.")}
        let delay=60_000u64<<attempt;
        g.auth.lock().unwrap().retry_at=Some(now()+delay);
        let until=Instant::now()+Duration::from_millis(delay);
        while Instant::now()<until&&!g.stopped(){std::thread::sleep(Duration::from_millis(200))}
    }
}

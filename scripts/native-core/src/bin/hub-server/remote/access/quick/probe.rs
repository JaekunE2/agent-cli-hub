use super::*;
async fn verify(url:&str,key:&str)->Option<bool>{
    let c=reqwest::Client::builder().timeout(Duration::from_secs(6)).no_proxy()
        .redirect(reqwest::redirect::Policy::none()).build().ok()?;
    let mut res=c.get(url).send().await.ok()?;
    if res.status().is_server_error(){return None}
    if res.status()!=Code::OK||!eq(header(res.headers(),"x-hub-gate"),key){return Some(false)}
    let mut body=Vec::new();
    while let Some(b)=res.chunk().await.ok()?{
        if body.len()+b.len()>16384{return Some(false)}
        body.extend_from_slice(&b)
    }
    Some(String::from_utf8_lossy(&body).contains("action=\"/unlock\""))
}
pub(super) async fn run(g:Arc<Gate>,url:String,minutes:u64){
    let mut stop=g.stop.subscribe();
    let mut hub=g.h.stop.subscribe();
    {
        let mut a=g.auth.lock().unwrap();
        a.origin=url.clone();a.checking="외부 접속 확인 중…".into();
    }
    for i in 0usize..{
        if g.stopped(){return}
        let ok=tokio::select!{
            _=stop.changed()=>return,_=hub.changed()=>return,
            out=verify(&url,&g.marker)=>out
        };
        if ok==Some(true){
            {
                let mut a=g.auth.lock().unwrap();
                if g.stopped(){return}
                a.ready=true;a.checking.clear();
                a.expires=(minutes!=0).then(||now()+minutes*60000);
            }
            if minutes!=0{
                tokio::select!{
                    _=stop.changed()=>{},_=hub.changed()=>{},
                    _=tokio::time::sleep(Duration::from_secs(minutes*60))=>fail(&g,"시간이 만료되었습니다.")
                }
            }
            return
        }
        if i>=12&&ok==Some(false)||i>=28&&minutes!=0{return fail(&g,"외부 인증 화면을 확인하지 못했습니다. 재연결하세요.")}
        let seconds=if i<12{10}else if i<28{30}else{60};
        g.auth.lock().unwrap().checking=format!("외부 접속 확인 대기 · {seconds}초 간격으로 자동 확인 중");
        tokio::select!{
            _=stop.changed()=>return,_=hub.changed()=>return,
            _=tokio::time::sleep(Duration::from_secs(seconds))=>{}
        }
    }
}

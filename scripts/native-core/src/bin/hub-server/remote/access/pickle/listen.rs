use super::*;
static CURRENT:Mutex<Option<(u16,watch::Sender<bool>)>>=Mutex::new(None);
static CHANGE:tokio::sync::Mutex<()>=tokio::sync::Mutex::const_new(());
pub(in crate::remote::access) fn active(port:u16)->bool{
    CURRENT.lock().unwrap().as_ref().is_some_and(|(p,s)|*p==port&&!*s.borrow())
}
pub(in crate::remote::access) fn start(h:Hub){
    if h.port!=7777||!settings::enabled(){return}
    tokio::spawn(async move{let _=bind(&h,None).await;});
}
pub(super) async fn bind(h:&Hub,change:Option<(File,Option<V>,V)>)->Result<()>{
    if h.port!=7777{return Err(NO)}
    let _serial=CHANGE.lock().await;
    let initial=settings::load()?;
    let p=change.as_ref().and_then(|(_,_,v)|v["port"].as_u64()).unwrap_or(initial["port"].as_u64().ok_or(INVALID)?);
    if !(1024..=65535).contains(&p)||matches!(p,7777|7779|7795|7796){return Err(INVALID)}
    let port=p as u16;
    let listener=if active(port){None}else{
        Some(TcpListener::bind(("127.0.0.1",port)).await.map_err(|_|(Code::CONFLICT,"피클 수신 포트가 사용 중입니다."))?)
    };
    if let Some((f,old,v))=change{
        let _g=WRITE.lock().map_err(|_|IO)?;
        if f.read()?!=old{return Err(COLLISION)}
        f.save(&v)?
    }
    let Some(l)=listener else{return Ok(())};
    let (tx,mut stop)=watch::channel(false);
    let mut hub=h.stop.subscribe();
    if let Some((_,old))=CURRENT.lock().unwrap().replace((port,tx.clone())){old.send_replace(true);}
    let router=Router::new().route("/upload",post(upload)).route("/{key}/upload",post(upload)).fallback(local).with_state((h.clone(),port));
    tokio::spawn(async move{
        if !*stop.borrow()&&!*hub.borrow(){
            let _=axum::serve(l,router).with_graceful_shutdown(async move{
                tokio::select!{_=hub.changed()=>(),_=stop.changed()=>()}
            }).await;
        }
        tx.send_replace(true);
    });
    Ok(())
}
async fn local(State((h,p)):State<(Hub,u16)>,uri:Uri,m:Method,x:HeaderMap,b:Bytes)->Response{
    let host=header(&x,"host").to_owned();
    if !active(p)||host!=format!("127.0.0.1:{p}")&&host!=format!("localhost:{p}"){return Code::FORBIDDEN.into_response()}
    public::serve(h,format!("http://{host}"),"",m,uri,x,b).await
}
async fn upload(State((h,p)):State<(Hub,u16)>,uri:Uri,x:HeaderMap,b:axum::body::Body)->Response{
    let host=header(&x,"host").to_owned();
    if !active(p)||host!=format!("127.0.0.1:{p}")&&host!=format!("localhost:{p}"){return Code::FORBIDDEN.into_response()}
    public_upload(h,format!("http://{host}"),"",uri,x,b).await
}

use super::*;
mod state;
mod origins;
mod bind;
mod service;
mod bridge;
pub(super) use bridge::funnel;
struct Runtime{
    vpn:vpn::List,
    https:Option<Arc<Gate>>,
    bridge:Option<Arc<Gate>>,
}
static STORE:tokio::sync::Mutex<Runtime>=tokio::sync::Mutex::const_new(
    Runtime{vpn:std::collections::BTreeMap::new(),https:None,bridge:None});
pub(super) async fn info(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri)->Reply{
    call(h,headers,uri,None).await
}
pub(super) async fn update(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,Json(b):Json<V>)->Reply{
    call(h,headers,uri,Some(b)).await
}
async fn call(h:Hub,headers:HeaderMap,uri:Uri,b:Option<V>)->Reply{
    if !local(&h,&headers){return error(NO)}
    let task=tokio::spawn(async move{
        let mut s=STORE.lock().await;
        if !enabled(){return Err(NO)}
        if uri.path()=="/api/dots/relay/funnel"{return s.funnel(&h,b.as_ref()).await}
        s.settings(&h,b.as_ref(),uri.path()=="/api/remote").await
    });
    match task.await.unwrap_or(Err(IO)){
        Ok(v)=>(Code::OK,Json(v)),Err(e)=>error(e)
    }
}
pub(in crate::remote) fn restore(h:Hub){
    if h.port!=7777{return}
    tokio::spawn(async move{
        let mut stop=h.stop.subscribe();
        if *stop.borrow(){return}
        loop{
            if enabled(){
                if let Ok(mut s)=STORE.try_lock(){
                    let prefs=state::read().ok().map(|(_,v)|v).unwrap_or_default();
                    let had_https=s.https.as_ref().is_some_and(|g|!g.stopped());
                    if prefs["vpn"].is_string()&&prefs["vpn"]!="off"||!s.vpn.is_empty(){
                        if s.settings(&h,None,false).await.is_err(){
                            for (_,g) in std::mem::take(&mut s.vpn){g.shutdown()}
                        }
                    }
                    if prefs["https"].as_u64().unwrap_or(0)==0{
                        if let Some(g)=s.https.take(){g.shutdown()}
                    }else if had_https||prefs["vpn"]=="off"{
                        let mut check=prefs;
                        if s.service(&h,&mut check,None).await.is_err(){
                            if let Some(g)=s.https.take(){g.shutdown()}
                        }
                    }
                    if !pickle::active(7792)||s.funnel(&h,None).await.is_err(){
                        if let Some(g)=s.bridge.take(){g.shutdown()}
                    }
                }
            }else{
                quick::shutdown();
                let mut s=STORE.lock().await;
                for (_,g) in std::mem::take(&mut s.vpn){g.shutdown()}
                if let Some(g)=s.https.take(){g.shutdown()}
                if let Some(g)=s.bridge.take(){g.shutdown()}
            }
            tokio::select!{
                _=stop.changed()=>return,
                _=tokio::time::sleep(Duration::from_secs(45))=>{}
            }
        }
    });
}

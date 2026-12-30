use super::*;
pub(in crate::remote::access) fn start(h:Hub){
    if h.port!=7777{return}
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        let mut health=health::Health::default();
        let mut previous=String::new();
        loop{
            if *stop.borrow(){return}
            let hub=h.clone();
            (health,previous)=tokio::task::spawn_blocking(move||{
                let next=inspect(hub,&previous,&mut health).unwrap_or_default();
                (health,next)
            }).await.unwrap_or_default();
            tokio::select!{
                _=stop.changed()=>return,
                _=tokio::time::sleep(Duration::from_secs(45))=>{}
            }
        }
    });
}
fn inspect(h:Hub,previous:&str,health:&mut health::Health)->Option<String>{
    let apps=file("apps.json").ok()?.read().ok()??;
    let (registered,port)=resolve(&apps).ok()?;
    let state=tokio::runtime::Handle::current().block_on(fetch::proxy(port,"status",None)).unwrap_or_default();
    let runs=file("app-runs.json").ok()?.read().ok()?.unwrap_or_default();
    let run=&runs[text(&registered["id"])][0];
    if let Some(change)=health.change(&state,run,now()){
        crate::relay::board::activity::monitor::relay(change.occurrence,change.error);
    }
    if state["offline"]!=true||state["paused"]==true{return None}
    let (id,app)=candidate()?;
    if &app!=registered||run["runId"]!=id{return None}
    if previous!=id{return Some(id)}
    let _lease=crate::activity::begin(&h,"릴레이 복구")?;
    {
        let _g=WRITE.lock().ok()?;
        let f=file(FILE).ok()?;
        let mut cfg=f.read().ok()??;
        if candidate()? !=(id.clone(),app.clone())||*h.stop.borrow(){return None}
        cfg["at"]=now().into();
        f.save(&cfg).ok()?;
    }
    let _=crate::store::action::recover_dots(h,app,&id);
    None
}

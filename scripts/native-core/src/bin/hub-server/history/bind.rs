use super::{files,Source,parse,catalog,policy,smart,json,V};
use crate::Hub;
use tokio::{task::spawn_blocking,time::{sleep,Duration}};
#[path="../../../bind_proof.rs"] mod fingerprint;
mod search;
mod agy;
mod verify;
pub(crate) fn same_profile(id:&str,home:Option<&str>)->bool{
    let root=home.map(std::path::PathBuf::from).or_else(||search::root(None));
    catalog::lookup(id).is_some_and(|s|s.agent=="codex"&&root.as_ref().is_some_and(|p|
        *p==s.root||crate::store::accounts::profile::shared(p).as_ref()==Some(&s.root)))
}

async fn request(h:&Hub,body:V)->Option<V>{
    let url=format!("http://127.0.0.1:{}/launch",h.host.port);
    let r=h.host.client.post(url).header("x-token",&h.auth.token).json(&body)
        .send().await.ok()?.error_for_status().ok()?.json::<V>().await.ok()?;
    (r["ok"]==true).then_some(r)
}
pub(super) async fn pending(h:&Hub,id:&str,t:&V,change:Option<bool>)->Option<V>{
    if !h.host.launch||!matches!(t["agent"].as_str(),Some("codex"|"agy"))||t["operator"]==true||!t["exited"].is_null(){return None}
    let started=t["startedAt"].as_u64()?;
    let r=request(h,json!({"op":"smart","id":id,"startedAt":started,"enabled":change})).await?;
    let key=format!("term:{id}:{started}");
    if change.is_some(){crate::events::publish(&h.bus,"chat-progress",&json!({"termId":id}))}
    Some(json!({"available":true,"key":key,"enabled":r["enabled"],"recent":[],"storeUpdatedAt":0,"updatedAt":0}))
}
pub(crate) fn observe(h:&Hub,raw:&str){
    let Ok(probe)=serde_json::from_str::<V>(raw)else{return};
    if !probe["id"].is_string()||!probe["hash"].is_string()||!probe["at"].is_u64(){return}
    let hub=h.clone();
    tokio::spawn(async move{
        let mut stop=hub.stop.subscribe();
        tokio::select!{_=stop.changed()=>{},_=attach(hub,probe)=>{}}
    });
}
async fn attach(h:Hub,p:V)->Option<()>{
    let mut scan=spawn_blocking(move||search::Scan::new(p)).await.ok()??;
    for ms in [0,250,650,1500,3000,6000,12000,24000]{
        if ms!=0{sleep(Duration::from_millis(ms)).await}
        let (state,found)=spawn_blocking(move||{let hit=scan.check();(scan,hit)}).await.ok()?;
        scan=state;
        let Some(src)=found else{continue};
        let p=&scan.probe;
        let bound=request(&h,json!({"op":"bind","id":p["id"],"startedAt":p["startedAt"],
            "probe":p,"sessionId":src.id})).await?;
        let id=src.id.clone();
        let agent=src.agent;
        let generation=p["spawned"].clone();
        catalog::remember(src);
        let term=p["id"].as_str()?.to_owned();
        let started=p["startedAt"].as_u64()?;
        let card=p["projectTask"].clone();
        spawn_blocking(move||{
            crate::workspace::remember::bound(&term,agent,&id,&generation);
            if bound["enabled"]==true{smart::initialize(&id,&h,&term,started);}
            if card.is_object(){crate::projects::bind(&h,&card,&term,&id,started)}
            else{crate::sessions::bind(&h,&term,&id,started);}
        }).await.ok()?;
        break
    }
    Some(())
}

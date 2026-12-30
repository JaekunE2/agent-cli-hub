use super::*;
pub(in crate::remote::access::pickle) fn start(h:&Hub){
    if h.port!=7777||!pickle_enabled(){return}
    let h=h.clone();
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        let mut last=Instant::now();
        loop{
            tokio::select!{
                _=stop.changed()=>return,
                _=tokio::time::sleep(Duration::from_secs(5))=>{}
            }
            if *stop.borrow(){return}
            let active=status::tracking()&&last.elapsed()>=Duration::from_secs(20);
            if !active&&pickle_status()["asks"]==0{continue}
            if active{last=Instant::now()}
            let ctx=h.clone();
            let _=tokio::task::spawn_blocking(move||{
                if settings::load().is_err(){return}
                if pickle_status()["asks"]!=0{pending(&ctx)}
                if active{let _=handoff::follow(&ctx);}
            }).await;
        }
    });
}
fn choice(r:&V)->Option<bool>{
    if request::stale(r){return Some(false)}
    let v=ticket(text(&r["id"])).ok()?.read().ok()??;
    if !same(&v,r){return None}
    match text(&v["status"]){"approved"=>Some(true),"denied"|"expired"=>Some(false),_=>None}
}
pub(super) fn pending(h:&Hub){
    for (name,k,waiting) in [(DB,"reqs","pending"),("handoffs.json","items","approval")]{
        let Ok(d)=data(name)else{continue};
        for r in rows(&d[k]).iter().filter(|r|r["status"]==waiting){
            if *h.stop.borrow(){return}
            if let Some(ok)=choice(r){
                let id=text(&r["id"]);
                if k=="reqs"{let _=request::decide(h,id,ok);}
                else{let _=handoff::run(h,"approve",&json!({"id":id,"ok":ok}),true);}
            }
        }
    }
}

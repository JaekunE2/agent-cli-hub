use super::*;
use crate::Hub;
pub(super) async fn update(h:&Hub,c:&V,f:File,d:V,manual:bool)->Reply{
    let (f,mut d)=if manual{monitor::inspect(c,f,d).await?}else{(f,d)};
    let o=d["options"].clone();
    if manual||o["receive"]==true||o["share"]==true{
        sync::update(h,c,&mut d).await?;
    }
    if o["repeat"]==true&&!text(&o["project"]).is_empty(){
        for r in d["issues"].as_array_mut().unwrap(){
            if r["kind"]!="project"&&r["card"].is_null()&&r["resolved"]!=true&&r["recoveredAt"].is_null()&&
                r["count"].as_i64().unwrap_or(0)>=2&&r["openedAt"].as_i64().unwrap_or(0)>=o["repeatFrom"].as_i64().unwrap_or(i64::MAX){
                cards::link(h,r,text(&o["project"])).await?;
            }
        }
    }
    if o["share"]==true{
        let key=rows(&d["issues"]).iter().find(|r|r["automatic"]==true&&r["resolved"]!=true&&r["uncertain"]!=true&&
            r["replied"]!=true&&r["recoveredAt"].is_null()==r["postId"].is_null()).map(|r|r["id"].clone());
        if let Some(key)=key{return issue::share(c,f,d,&key).await}
    }
    if o["report"]==true&&o["receive"]==true{return follow::dispatch(c,f,d).await}
    state::save(f,d).await
}
async fn check(h:&Hub)->Result<(),Fail>{
    let _guard=WRITE.lock().await;
    if !tokio::task::spawn_blocking(||{
        config::dir().is_some_and(|p|p.join("chbook.json").exists())||std::path::Path::new("data/chbook.json").exists()
    }).await.unwrap_or(false){return Ok(())}
    let c=current().await?;
    let (file,d)=state::load(&c).await?;
    if !["receive","share","repeat"].iter().any(|k|d["options"][*k]==true){return Ok(())}
    if c["url"]==""&&d["options"]["repeat"]!=true{return Ok(())}
    let _=update(h,&c,file,d,false).await?;
    crate::events::publish(&h.bus,"chbook",&json!({}));
    Ok(())
}
pub(crate) fn start(h:Hub){
    settings::select_existing();
    monitor::start(h.clone());
    if h.port!=7777{return}
    for projects in [true,false]{
        let hub=h.clone();
        tokio::spawn(async move{poll(hub,projects).await});
    }
}
async fn poll(h:Hub,projects:bool){
    let mut stop=h.stop.subscribe();
    loop{
        if *stop.borrow(){return}
        if projects{
            let _=monitor::check_projects(&h).await;
        }else{
            let _=check(&h).await;
        }
        tokio::select!{
            _=stop.changed()=>return,
            _=tokio::time::sleep(std::time::Duration::from_secs(60))=>{}
        }
    }
}

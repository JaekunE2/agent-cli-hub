use super::*;
use std::sync::LazyLock;
mod turns;
static JOBS:LazyLock<Mutex<HashMap<String,Arc<AtomicBool>>>>=LazyLock::new(Default::default);
static PLANS:LazyLock<Mutex<HashMap<String,V>>>=LazyLock::new(Default::default);
pub(super) fn armed(id:&str)->bool{PLANS.lock().is_ok_and(|v|v.contains_key(id))}
pub(super) async fn start(h:&Hub,id:&str,v:V)->Result<V>{
    if v["stop"]==true{
        PLANS.lock().map_err(|_|storage())?.remove(id);
        let jobs=JOBS.lock().map_err(|_|storage())?;
        if let Some(job)=jobs.get(id){job.store(true,Ordering::Release)}
        return Ok(json!({"stopping":jobs.contains_key(id)}))
    }
    let snapshot=room::request(h,id,"GET",&[],json!({}),false).await?;
    let (topic,team,q)=turns::input(&v,&snapshot)?;
    if v["onReject"]==true&&q.is_null(){
        PLANS.lock().map_err(|_|storage())?.insert(id.to_owned(),json!({"agents":team,"topic":topic}));
        return Ok(json!({"armed":true}))
    }
    let Some(work_guard)=crate::activity::begin(h,"직접 호출·협업")else{return Err(busy())};
    let stop=Arc::new(AtomicBool::new(false));
    {
        let mut jobs=JOBS.lock().map_err(|_|storage())?;
        if jobs.contains_key(id){return Err(busy())}
        jobs.insert(id.into(),stop.clone());
    }
    let h=h.clone();
    let id=id.to_owned();
    tokio::spawn(async move{
        let _lease=work_guard;
        let result=turns::run(&h,&id,&topic,&team,&q,stop).await;
        JOBS.lock().map_err(|_|storage())?.remove(&id);
        result
    }).await.map_err(|_|storage())?
}
pub(in crate::projects) fn discuss(h:&Hub,p:&V,t:&V){
    let id=text(&p["id"]).to_owned();
    let Some(mut plan)=PLANS.lock().ok().and_then(|mut m|m.remove(&id))else{return};
    plan["topic"]=json!(format!("{}\n검토 반려 · {}\n{}",clip(&plan["topic"],900),
        clip(&t["title"],100),clip(&t["reviewNote"],1200)));
    let h=h.clone();
    tokio::spawn(async move{
        if start(&h,&id,plan).await.is_err(){
            let v=json!({"title":"자동 회의 미완료","addIssue":{"summary":"호출 권한과 한도를 확인하세요."}});
            let _=room::request(&h,&id,"POST",&["reviews"],v,false).await;
        }
    });
}

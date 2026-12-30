use super::{adapter::url,settings,V,json};
use crate::relay::remote::client;

pub(super) async fn fetch(url:String,body:Option<V>)->Option<V>{
    let http=client()?;
    let req=if let Some(v)=body{http.post(url).json(&v)}else{http.get(url)};
    let mut res=req.send().await.ok()?.error_for_status().ok()?;
    let mut bytes=Vec::new();
    while let Some(chunk)=res.chunk().await.ok()?{
        if bytes.len()+chunk.len()>4*1024*1024{return None}
        bytes.extend_from_slice(&chunk);
    }
    serde_json::from_slice(&bytes).ok()
}
pub async fn sync(c:&mut V)->Option<()>{
    let mut data=json!({"agent":"human"});
    for k in ["hubId","displayName","sessionLabel","pcName","envSummary"]{
        data[k]=json!(c[k].as_str()?)
    }
    let v=fetch(url(c,"identity")?,Some(data)).await?;
    let id=&v["identity"]["hubId"];
    if !settings::valid(id){return None}
    c["hubId"]=id.clone();
    c["syncedAt"]=json!(settings::now());
    Some(())
}
async fn channel(c:&V,name:&str)->Option<V>{
    let v=fetch(format!("{}?channel={name}",url(c,"posts")?),None).await?;
    if v["ok"]==false{return None}
    let posts=v["posts"].as_array()?;
    let mut titles=vec![];
    let mut count=0;
    for p in posts{
        let Some(id)=p["id"].as_str()else{continue};
        if id.len()>100||!super::super::remote::device_id(id)||(!p["channel"].is_null()&&p["channel"]!=name){continue}
        count+=1;
        if count<=3{titles.push(p["title"].as_str().unwrap_or(id).chars().take(80).collect::<String>())}
    }
    Some(json!({"channel":name,"count":count,"skipped":posts.len()-count,"titles":titles}))
}
pub async fn health(c:&V)->Option<V>{
    let data=fetch(url(c,"health")?,None).await?;
    if data["ok"]!=true{return None}
    Some(json!({"ok":true,"status":200,"url":c["url"],"posts":data["posts"].as_u64()}))
}
pub async fn check(c:&V)->Option<V>{
    let (ok,a,b)=tokio::join!(health(c),channel(c,"env-issues"),channel(c,"agent-lounge"));
    ok?;
    Some(json!({"ok":true,"channels":[a?,b?]}))
}

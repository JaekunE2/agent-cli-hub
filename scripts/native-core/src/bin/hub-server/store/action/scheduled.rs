use super::*;
use crate::schedule::storage::digest;
mod receipt;
pub(crate) use receipt::status;

pub(crate) fn catalog()->Vec<V>{
    let Ok((_,db))=disk::snapshot("apps.json")else{return vec![]};
    rows(&db["apps"]).iter().filter_map(|app|{
        let actions:Vec<_>=rows(&app["actions"]).iter().filter(|a|summary::automatic(a)).map(|a|{
            let labels:Vec<_>=rows(&a["params"]).iter().map(|p|p["label"].as_str().unwrap_or(text(&p["key"]))).collect();
            let mut row=json!({"id":a["id"],"label":a["label"],"kind":a["kind"],"inputs":labels});
            if a["kind"]=="local"{row["model"]=a["model"].clone()}
            row
        }).collect();
        (!actions.is_empty()).then(||json!({"id":app["id"],"name":app["name"],"actions":actions}))
    }).collect()
}

fn resolve(t:&V)->Option<(V,V,String)>{
    let db=disk::snapshot("apps.json").ok()?.1;
    let mut found=rows(&db["apps"]).iter().filter(|a|a["id"]==t["appId"]);
    let app=found.next()?;
    if found.next().is_some()||!manifest::valid_id(text(&app["id"])){return None}
    let action=prepare::choose(app,t).ok()?;
    if !summary::automatic(&action){return None}
    let key=digest(json!([app["id"],app["createdAt"],app["cwd"],action]).to_string().as_bytes());
    Some((app.clone(),action,key))
}
pub(crate) fn identity(t:&V)->Option<V>{
    let (app,action,key)=resolve(t)?;
    Some(json!({"key":key,"appName":app["name"],"actionLabel":action["label"]}))
}
pub(crate) fn begin(h:Hub,item:&V,id:&str)->Result<(),&'static str>{
    let t=&item["target"];
    let (app,a,key)=resolve(t).ok_or("TARGET_MISSING")?;
    if *h.stop.borrow()||item["nativeAppKey"]!=key{return Err("TARGET_UNAVAILABLE")}
    let seconds=item["timeoutSec"].as_u64().unwrap_or(900).clamp(30,3600);
    let job=prepare::reserve(h,app,a,None,None,json!({}),Some((id,seconds))).map_err(|(c,_)|
        if c==Code::CONFLICT{"TARGET_BUSY"}else{"TARGET_UNAVAILABLE"})?;
    tokio::spawn(execute::run(job));
    Ok(())
}


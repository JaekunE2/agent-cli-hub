use super::*;
mod tick;
pub(super) use tick::collect;
fn key(t:&Target)->V{
    let id=&t.project["id"];
    let task=text(&t.task["id"]);
    json!({"key":json!([id,task]).to_string(),"id":id,"task":task,"cwd":t.cwd,"version":t.project["currentVersion"]})
}
fn matches(t:&Target,r:&V,d:&V)->bool{
    r["version"]==t.project["currentVersion"]&&r["cwd"]==t.cwd&&r["number"]==d["ref"]["number"]&&
        r["commit"]==d["commit"]&&r["commit"]==d["ref"]["commit"]&&r["base"]==d["base"]&&r["branch"]==d["branch"]
}
pub(in crate::projects::plan::forge) async fn reviews(t:&Target,b:&V,mut data:V)->Result<V>{
    let k=Kind::Review;
    let mut new=key(t);
    let mut old=k.get(&new).await.map_err(error)?;
    if b["action"]=="unwatch"{
        if !old.is_null(){k.save(&old,&V::Null).await.map_err(error)?}
        return Ok(json!({"stopped":true}))
    }
    if b["action"]=="watch"{
        if !active(t)||!data["reviewError"].is_null()||!oid(&b["commit"])||
            !matches(t,&json!({"cwd":t.cwd,"version":t.project["currentVersion"],"number":b["number"],
                "commit":b["commit"],"base":b["base"],"branch":b["branch"]}),&data){return Err(stale())}
        for field in ["branch","base","commit"]{new[field]=data[field].clone()}
        new["number"]=data["ref"]["number"].clone();
        new["expanded"]=json!(true);
        new["seen"]=json!(rows(&data["notes"]).iter().map(|v|&v["id"]).collect::<Vec<_>>());
        k.save(&old,&new).await.map_err(error)?;
        old=new;
    }
    data["watching"]=json!(!old.is_null());
    data["watchStale"]=json!(!old.is_null()&&!matches(t,&old,&data));
    Ok(data)
}

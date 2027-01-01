use super::*;
use axum::extract::Path as Id;

mod info;
pub(crate) async fn web_apps()->Vec<V>{
    let Ok(store)=disk::load().await else{return vec![]};
    rows(&store["apps"]).iter().filter(|a|a["type"]=="url").filter_map(|app|{
        let mut out=json!({});
        info::settings(app,&mut out);
        let url=out["viewUrl"].as_str()?;
        Some(json!({"id":app["id"],"label":app["name"],"sub":app["description"],
            "url":url,"storeApp":true,"icon":"🧩","aiRelay":out["aiRelay"]==true&&app["enabled"]!=false}))
    }).collect()
}
pub(super) fn public(app:&V,runs:&V)->V{
    let mut out=json!({"env":{},"secretRefs":[]});
    for key in ["id","name","version","description","usage","purpose","type","cwd",
        "actions","outputs","session","schedule","hubPlugin","healthPath","createdAt","updatedAt"]{
        if let Some(v)=app.get(key){out[key]=v.clone()}
    }
    info::settings(app,&mut out);
    if let Some(source)=app["storeSource"].as_object(){
        let mut value=json!({});
        for k in ["key","repo","version","digest","manifestId","commit","dirty"]{
            if let Some(v)=source.get(k){value[k]=v.clone()}
        }
        out["storeSource"]=value;
        out["removalMode"]=json!("archive");
    }
    let id=text(&app["id"]);
    let mut own=rows(&runs[id]).iter().filter(|r|runs::matches_app(r,id));
    let last=own.clone().next().unwrap_or(&V::Null);
    if let Some(r)=own.find(|r|r["status"]=="running"){
        out["activeRunId"]=r["runId"].clone();
    }
    out["status"]=json!(match text(&last["status"]){_ if out["activeRunId"].is_string()=>"running","running"=>"running","error"=>"error",_=>"idle"});
    if last.is_object(){
        let mut info=json!({});
        for k in ["id","runId","actionId","status","startedAt","endedAt","code","finishedAt","exitCode"]{
            if let Some(v)=last.get(k).filter(|v|!v.is_object()&&!v.is_array()){info[k]=v.clone()}
        }
        out["latestRun"]=info;
    }
    out
}
async fn load(id:Option<String>,target:Option<String>)->Reply{
    let store=disk::load().await?;
    spawn_blocking(move||{
        let file=std::env::current_dir().map_err(|_|unavailable())?.join("data/app-runs.json");
        let runs=disk::read(&file,16*1024*1024).and_then(|b|disk::parse(&b)).unwrap_or_default();
        let apps=rows(&store["apps"]).iter().filter(|a|a["id"].is_string());
        if let Some(id)=id{
            let app=apps.into_iter().find(|a|a["id"]==id).ok_or_else(||fail(Code::NOT_FOUND,"등록되지 않은 앱입니다."))?;
            return Ok(Json(json!({"app":info::summary(app,&runs,true)})))
        }
        Ok(Json(json!({"apps":apps.map(|a|info::summary(a,&runs,target.as_deref().is_some_and(|id|id=="*"||a["id"]==id))).collect::<Vec<_>>()})))
    }).await.map_err(|_|unavailable())?
}
pub async fn list(h:HeaderMap,Query(mut q):Query<Params>)->Reply{
    local(&h)?;
    load(None,q.remove("outputs")).await
}
pub async fn one(h:HeaderMap,axum::extract::State(hub):axum::extract::State<crate::Hub>,Id(id):Id<String>)->Reply{
    local(&h)?;
    let Json(mut body)=load(Some(id),None).await?;
    let app=&mut body["app"];
    if !text(&app["cwd"]).is_empty()||!text(&app["session"]["pinnedSessionId"]).is_empty(){
        app["linkedSession"]=link::summary(&hub,app).await;
    }
    Ok(Json(body))
}

// Relay clients must not receive local commands, paths, variables or credentials.
pub(crate) async fn relay(id:Option<&str>)->(Code,Json<V>){
    let Json(data)=match load(None,None).await{Ok(v)=>v,Err(e)=>return e};
    let apps=rows(&data["apps"]).iter().map(|app|{
        let mut card=json!({"readOnly":true});
        for k in ["id","name","type","purpose","version","description","status","createdAt","updatedAt","activeRunId"]{
            if let Some(v)=app.get(k).filter(|v|!v.is_object()&&!v.is_array()){card[k]=v.clone()}
        }
        if app["latestRun"].is_object(){card["latestRun"]=app["latestRun"].clone()}
        card
    });
    if let Some(id)=id{
        let Some(app)=apps.into_iter().find(|a|a["id"]==id)else{
            return fail(Code::NOT_FOUND,"등록되지 않은 앱입니다.")
        };
        return (Code::OK,Json(json!({"app":app})))
    }
    (Code::OK,Json(json!({"apps":apps.collect::<Vec<_>>(),"readOnly":true})))
}

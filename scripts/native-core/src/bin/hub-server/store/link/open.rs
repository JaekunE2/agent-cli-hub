use super::*;
use crate::library::files;
mod executable;
pub(crate) use executable::resolve;
#[cfg(windows)]pub(crate) use executable::extend_shell_path;

fn spec(item:V,port:u16)->Result<V,Fail>{
    let pinned=text(&item["session"]["pinnedSessionId"]);
    let mut cwd=text(&item["cwd"]).to_owned();
    let (agent,args)=if pinned.is_empty(){
        let agent=match text(&item["session"]["preferredAgent"]){
            ""|"claude"=>"claude","codex"=>"codex","agy"=>"agy",
            _=>return Err(fail(Code::BAD_REQUEST,"지원하지 않는 앱 CLI입니다.")),
        };
        (agent,json!([]))
    }else{
        let (agent,dir)=crate::history::resume_source(pinned).ok_or_else(changed)?;
        if dir.is_empty()||agent=="codex"&&!crate::history::bind::same_profile(pinned,None){return Err(changed())}
        cwd=dir;
        let flag=match agent{"codex"=>"resume","claude"=>"--resume","agy"=>"--conversation",_=>return Err(changed())};
        (agent,json!([flag,pinned]))
    };
    let path=files::absolute(&cwd).map_err(|_|changed())?;
    if !files::directory(&path).unwrap_or(false){return Err(changed())}
    let id=crate::auth::random().map_err(|_|unavailable())?;
    let mut request=executable::resolve(agent,args)?;
    request["id"]=json!(format!("app-{}",&id[..20]));
    request["cwd"]=json!(path);
    request["env"]=crate::launch::child_env(text(&request["id"]),agent,"",port)?;
    request["meta"]=json!({"appId":item["id"],"title":format!("🧩 {}",text(&item["name"])),
        "agent":agent,"cwd":path,"status":"idle","spawnedAt":crate::usage::millis()});
    if !pinned.is_empty(){
        request["meta"]["sessionId"]=json!(pinned);
        request["meta"]["appPinnedSessionId"]=json!(pinned);
    }
    Ok(request)
}

pub async fn open(h:HeaderMap,State(hub):State<Hub>,Id(id):Id<String>)->Reply{
    local(&h)?;
    tokio::spawn(async move{
        let _guard=writer()?;
        let item=app(&id).await?;
        if let Some(t)=find(&hub,&item).await?{
            return Ok(Json(json!({"ok":true,"term":t,"existing":true})))
        }
        let port=hub.port;
        let b=spawn_blocking(move||spec(item,port)).await.map_err(|_|unavailable())??;
        if hub.host.launch{
            let t=crate::launch::start_pty(&hub,b).await?;
            if !t["appId"].is_null()&&t["appId"]!=id{return Err(changed())}
            return Ok(Json(json!({"ok":true,"term":t,"existing":t["existing"]})))
        }
        let url=format!("http://127.0.0.1:{}/spawn",hub.host.port);
        let r=hub.host.client.post(url).header("x-token",&hub.auth.token).json(&b)
            .send().await.map_err(|_|offline())?.error_for_status().map_err(|_|offline())?;
        let t=r.json::<V>().await.map_err(|_|offline())?;
        if t["id"]!=b["id"]||t["meta"]["appId"]!=id||!t["exited"].is_null(){return Err(changed())}
        Ok(Json(json!({"ok":true,"term":crate::term::public(&t),"existing":false})))
    }).await.map_err(|_|unavailable())?
}

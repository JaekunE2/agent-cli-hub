use super::*;
mod action;
fn response(result:Result<V>)->Reply{
    match result{Ok(v)=>(Code::OK,Json(v)),Err(e)=>error(e)}
}
pub(super) async fn list(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,
    Query(q):Query<HashMap<String,String>>)->Reply{
    if !sessions::local(&headers){return error(NO)}
    response(tokio::task::spawn_blocking(move||{
        let cfg=servers::config()?;
        let state=state(h.port)?;
        if uri.path()=="/api/gpu/remote"{
            let id=q.get("host").ok_or(BAD)?;
            return servers::one(id,&cfg["gpu"],&state,true)
        }
        let disabled=q.get("all").is_some_and(|v|v=="1")||q.get("includeDisabled").is_some_and(|v|v=="1");
        let mut hosts=servers::snapshot(&state,&cfg["gpu"],false)?;
        hosts.retain(|v|!text(&v["ssh"]).is_empty()&&(disabled||v["remoteCliEnabled"]==true));
        for s in &mut hosts{
            if let Some(map)=s.as_object_mut(){map.remove("key");}
        }
        Ok(json!({"ok":true,"nativeRemote":true,"hosts":hosts}))
    }).await.unwrap_or(Err(IO)))
}
fn state(port:u16)->Result<V>{
    let file=crate::remote::gpu_queue(port);
    Ok(File::open(file)?.read()?.unwrap_or_default())
}
pub(super) async fn update(State(h):State<Hub>,headers:HeaderMap,OriginalUri(uri):OriginalUri,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return error(NO)}
    if !b.is_object()||b.to_string().len()>65536{return error(BAD)}
    let action=match uri.path(){
        "/api/remote-cli/install"=>"install",
        "/api/remote-cli/probe"=>"probe",
        _=>b["action"].as_str().unwrap_or("save")
    }.to_string();
    let mutation=matches!(action.as_str(),"save"|"delete");
    let _guard=if mutation{
        let Ok(guard)=HOSTS.try_write()else{return error((Code::CONFLICT,"다른 작업에서 서버 설정을 확인 중입니다."))};
        Some(guard)
    }else{None};
    let terms=if mutation{
        let Ok(data)=h.host.info(&h.auth.token).await else{return error(IO)};
        data["terms"].clone()
    }else{V::Null};
    response(tokio::task::spawn_blocking(move||action::apply(&action,&b,&terms,h.port)).await.unwrap_or(Err(IO)))
}

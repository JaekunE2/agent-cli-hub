use super::*;
pub(in crate::remote::access::pickle) fn run(cfg:&V,b:&V)->Result<V>{
    if !active(cfg["port"].as_u64().ok_or(IO)? as u16){return Err(COLLISION)}
    dispatch(cfg,b)
}
pub(in crate::remote::access::pickle) fn dispatch(cfg:&V,b:&V)->Result<V>{
    let name=text(&b["name"]);
    let base=text(&cfg["publicUrl"]);
    storage::open(name,|a|{
        let ready=!a.key.is_empty()&&now().saturating_sub(a.seen)<600000;
        match text(&b["op"]){
            "link"=>{
                if !base.starts_with("https://"){return Err(INVALID)}
                if a.key.is_empty(){a.key=secret()?}
                let url=format!("{base}/assistant/{name}/{}",a.key);
                let mut v=json!({"address":format!("{url}/mcp")});
                if a.bird{v["webAddress"]=format!("{url}/inbox").into()}
                Ok(v)
            }
            "unlink"=>{
                a.key.clear();a.seen=0;a.item=V::Null;
                Ok(json!({"ok":true}))
            }
            "state"=>{
                let mut v=json!({"ready":ready,"enabled":!a.key.is_empty(),"read":a.item["read"]==true});
                if a.bird{v["turn"]=a.item.clone();v["publicAddress"]=format!("{base}/assistant/bird/status").into()}
                Ok(v)
            }
            "queue"=>{
                let t=text(&b["text"]);
                if a.key.is_empty()||!a.bird&&!ready{return Err(DENY)}
                if !a.item.is_null()&&!(a.bird&&a.item["direct"]==true&&a.item["reply"].is_string()){return Err(COLLISION)}
                if t.trim().is_empty()||t.chars().count()>6000{return Err(INVALID)}
                let id=secret()?;
                let until=now()+if a.bird{86400000}else{310000};
                a.item=json!({"text":t,"until":until,"id":id,"direct":a.bird&&b["direct"]==true});
                Ok(json!({"id":id,"until":until}))
            }
            "result"|"cancel" if a.item.is_object()&&a.item["id"]==b["id"]=>{
                if b["op"]=="result"{return Ok(json!({"reply":a.item["reply"]}))}
                a.item=V::Null;Ok(json!({"ok":true}))
            }
            _=>Err(COLLISION)
        }
    })
}

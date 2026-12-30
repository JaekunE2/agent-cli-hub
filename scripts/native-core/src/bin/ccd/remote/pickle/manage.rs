use super::*;
pub(super) async fn call(c:&Client,a:&Args,by:&str)->Result<V>{
    let id=a.pos(2);
    match a.pos(1){
        "config"|"url"=>{
            let mut patch=json!({});
            if a.has("reset"){patch["reset"]=true.into()}
            if a.has("port"){patch["port"]=a.number("port")?.into()}
            for (field,flag) in [("publicUrl","public-url"),("stt","stt"),("python","python")]{
                if a.has(flag){patch[field]=a.get(flag).into()}
            }
            let v=if patch==json!({}){c.get(BASE).await?}else{post(c,"config",patch).await?};
            Ok(json!({"loginUrl":v["loginUrl"],"port":v["port"],"listening":v["listening"],"publicUrl":v["publicUrl"]}))
        }
        "sessions"=>{
            if !a.has("mode")&&!a.has("cwd"){return Ok(c.get(BASE).await?["sessions"].clone())}
            let mut v=json!({});
            if a.has("mode"){v["mode"]=a.get("mode").into()}
            if a.has("cwd"){v["cwd"]=json!(a.cwd()?)}
            post(c,"sessions/mode",v).await
        }
        "allow"|"deny"=>post(c,"sessions/decide",json!({"ok":a.pos(1)=="allow","id":id.to_ascii_uppercase()})).await,
        "share"|"unshare"=>{
            let on=a.pos(1)=="share";
            let term=if id.is_empty(){by}else{id};
            post(c,"sessions/share",if a.has("all"){json!({"all":on})}else{json!({"term":term,"on":on})}).await
        }
        "handoff"|"handoffs"=>match id{
            ""|"ls"=>Ok(c.get(&format!("{BASE}/handoffs")).await?["handoffs"].clone()),
            "new"=>post(c,"handoff",json!({"title":a.get("title"),"remaining":[prompt(a,3)?],"device":a.get("device"),"by":by,"task":a.get("task")})).await,
            "show"=>c.get(&format!("{BASE}/handoff/{}",encode(a.pos(3)))).await,
            "allow"|"deny"=>post(c,"handoff/decide",json!({"ok":id=="allow","id":a.pos(3)})).await,
            "cancel"=>post(c,"handoff/cancel",json!({"id":a.pos(3)})).await,
            _=>Err("ccd pickle handoff ls|new|show|allow|deny|cancel".into())
        }
        "report"=>post(c,"handoff/report",json!({"id":id,"status":a.or("status","doing"),"by":by,"text":prompt(a,3)?})).await,
        _=>Err("ccd pickle ls|add|show|say|files|attach|watch|unwatch|wait|done|drop|reopen|config|sessions|phone|handoff|report".into()),
    }
}

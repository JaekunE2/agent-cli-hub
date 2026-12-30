use super::*;
pub async fn route(s:App,req:Request)->Result<(u16,V)>{
    let (parts,body)=req.into_parts();
    let path=parts.uri.path();
    let method=parts.method.as_str();
    let has=|name:&str|parts.uri.query().unwrap_or("").split('&').any(|v|v.split('=').next()==Some(name));
    let mut meta=json!({"shareMode":s.share,"readOnly":s.readonly});
    match (method,path){
        ("GET","/api/meta")=>{},
        ("GET","/api/accounts")=>{
            let cfg=store::config(&s)?;
            let detected=if s.share{vec![]}else{store::detect(s.en)};
            let accounts:Vec<_>=rows(&cfg["accounts"]).iter().filter(|a|!s.share||!store::private(a)).map(|a|{
                let mut card=store::public(a);
                if s.share{card.as_object_mut().unwrap().retain(|k,_|!k.ends_with("Path"))}
                card
            }).collect();
            meta=json!({"autoDetect":cfg["autoDetect"],"detected":detected,"accounts":accounts});
        }
        ("GET","/api/usage")=>{
            meta["accounts"]=V::Array(cache::load(&s,has("force"),has("noagy")).await?);
            meta["generatedAt"]=json!(now());
        }
        ("POST","/api/agy/refresh") if !s.share=>{
            let token=fs::read_to_string(s.hub.join(".token")).unwrap_or_default();
            let r=Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none()).build()
                .map_err(|_|"local connection unavailable")?
                .post("http://127.0.0.1:7777/api/agy/usage").query(&[("t",token.trim())])
                .timeout(Duration::from_secs(25)).json(&json!({}));
            if !fetch::get(r).await.is_ok_and(|v|v["ok"]==true){
                return Ok((502,json!({"ok":false,"error":"Hub AGY refresh failed"})))
            }
            meta=json!({"ok":true})
        }
        _=>{
            let bytes=axum::body::to_bytes(body,64000).await.map_err(|_|"body too large")?;
            let v=if bytes.is_empty(){json!({})}else{serde_json::from_slice(&bytes).map_err(|_|"invalid JSON")?};
            return store::change(&s,method,path,v).await
        }
    }
    Ok((200,meta))
}

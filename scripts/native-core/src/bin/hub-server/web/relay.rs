use super::{release,spawn_blocking,Arc,auth};
use axum::http::Uri;
use base64::{Engine,engine::general_purpose::STANDARD};
use serde_json::{Value,json};
pub(super) mod bundle;
async fn asset(uri:&Uri,m:&Value,keys:&Arc<auth::Keys>)->Option<(u16,String)>{
    let mut request=axum::http::HeaderMap::new();
    if let Some(raw)=m["headers"].as_object(){
        for name in ["accept-encoding","if-none-match"]{
            if let Some((_,v))=raw.iter().find(|(k,_)|k.eq_ignore_ascii_case(name)){
                request.insert(name,v.as_str()?.parse().ok()?);
            }
        }
    }
    let res=if uri.path()=="/office-editor.js"{super::office::get(uri,&request).await}
        else{super::response::send(keys,uri,&request,true).await};
    let status=res.status().as_u16();
    let mut headers=json!({});
    for (k,v) in res.headers(){headers[k.as_str()]=json!(v.to_str().ok()?)}
    let body=axum::body::to_bytes(res.into_body(),64<<20).await.ok()?;
    let id=m["reqId"].clone();
    spawn_blocking(move||json!({"type":"http_res","reqId":id,"status":status,"headers":headers,
        "body":STANDARD.encode(body)}).to_string()).await.ok().map(|out|(status,out))
}
pub async fn handle(uri:&Uri,m:&Value,keys:&Arc<auth::Keys>)->Option<(u16,String)>{
    let path=uri.path();
    if !crate::plugins::relay::assets::allowed(path){return None}
    if path!="/"{return asset(uri,m,keys).await}
    let id=m["reqId"].clone();
    let mut headers=json!({"x-content-type-options":"nosniff","referrer-policy":"no-referrer"});
    let status=200;
    let body:String={
        let retry=uri.query().unwrap_or("").split('&').any(|s|s.split('=').next()==Some("hubRetry"));
        let page=release::loaded().await?;
        let packed=if retry{None}else{release::packed(page.clone(),true).await};
        let html=if let Some(data)=&packed{std::borrow::Cow::Borrowed(data.html.as_str())}
            else{crate::plugins::relay::assets::filter(&page.html)};
        let mut link=String::from("?hubRetry=1");
        for (key,value) in reqwest::Url::parse(&format!("http://localhost{uri}")).ok()?.query_pairs(){
            if matches!(&*key,"open"|"tab"|"lang")&&value.len()<=160{
                link.push_str("&amp;");
                link.push_str(&key);
                link.push('=');
                link.push_str(&percent_encoding::utf8_percent_encode(&value,percent_encoding::NON_ALPHANUMERIC).to_string());
            }
        }
        let readonly=m["role"]!="full";
        let head=format!("<head><script>window.QUICK_TUNNEL=true;window.HUB_RELAY=true;window.HUB_RELAY_NATIVE=true;window.HUB_RELAY_READONLY={readonly};window.LOCAL_TOKEN='relay-session'</script>");
        headers["content-type"]=json!("text/html; charset=utf-8");
        headers["cache-control"]=json!("no-store");
        html.replacen("<head>",&head,1).replace(r#"<div id="view"></div>"#,
            &format!(r#"<div id="view"></div><div class="relay-start" role="status">허브 연결 중 · <a href="{link}">다시 연결</a></div><style>#view:not(:empty)+.relay-start{{display:none}}</style>"#)).into()
    };
    spawn_blocking(move||json!({"type":"http_res","reqId":id,"status":status,"headers":headers,
        "body":STANDARD.encode(body)}).to_string()).await.ok().map(|out|(status,out))
}

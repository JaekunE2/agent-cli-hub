use super::*;
use reqwest::{Url,header::{HeaderMap,HeaderName}};
mod stream;
pub fn local(raw:&str,port:u16)->R<Url>{
    let mut u=Url::parse(raw).map_err(|_|BAD)?;
    if !matches!(u.scheme(),"http"|"https")||u.password().is_some()||!u.username().is_empty()||
       u.fragment().is_some()||u.port_or_known_default()==Some(port){return Err(BAD)}
    if u.host_str()==Some("localhost"){u.set_host(Some("127.0.0.1")).map_err(|_|BAD)?}
    if !matches!(u.host_str(),Some("127.0.0.1"|"[::1]")){
        return Err((Code::FORBIDDEN,"허브 PC에 등록한 루프백 주소만 연결을 검사합니다."))
    }
    Ok(u)
}
fn headers(cfg:&V)->Option<HeaderMap>{
    let mut h=HeaderMap::new();
    for (k,v) in cfg["headers"].as_object().into_iter().flatten(){
        let n=HeaderName::from_bytes(k.as_bytes()).ok()?;
        if matches!(n.as_str(),"content-length"|"host"|"transfer-encoding"|"connection"|"upgrade"|
            "proxy-authorization"|"cookie"|"x-token"|"x-hub-relay-role"|"mcp-session-id"){return None}
        h.insert(n,v.as_str()?.parse().ok()?);
    }
    let token=s(cfg,"bearer_token");
    if !token.is_empty()&&!h.contains_key("authorization"){
        h.insert("authorization",format!("Bearer {token}").parse().ok()?);
    }
    h.insert("accept","application/json, text/event-stream".parse().ok()?);
    h.insert("content-type","application/json".parse().ok()?);
    Some(h)
}
pub(super) fn init()->V{
    json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18",
        "capabilities":{},"clientInfo":{"name":"agent-cli-hub","version":"1.0.0"}}})
}
pub(super) fn ready()->V{json!({"jsonrpc":"2.0","method":"notifications/initialized"})}
pub(super) fn accepted(m:&V)->bool{
    m["jsonrpc"]=="2.0"&&m["id"]==1&&m["error"].is_null()&&
        !s(&m["result"],"protocolVersion").is_empty()&&!s(&m["result"]["serverInfo"],"name").is_empty()
}
pub(super) struct Session{client:reqwest::Client,url:Url,h:HeaderMap}
pub(super) async fn open(url:Url,cfg:&V)->Option<Session>{
    let client=crate::local_llm::network::client(10).ok()?;
    let mut h=headers(cfg)?;
    let response=client.post(url.clone()).headers(h.clone()).json(&init()).send().await.ok()?;
    if !response.status().is_success(){return None}
    if let Some(id)=response.headers().get("mcp-session-id"){h.insert("mcp-session-id",id.clone());}
    let msg=stream::read(response).await?;
    let protocol=s(&msg["result"],"protocolVersion");
    if !accepted(&msg){return None}
    h.insert("mcp-protocol-version",protocol.parse().ok()?);
    client.post(url.clone()).headers(h.clone()).json(&ready()).send().await.ok()?.status().is_success().then_some(Session{client,url,h})
}
pub async fn probe(url:Url,cfg:&V)->Option<()>{
    open(url,cfg).await.map(|_|())
}
impl Session{
    pub(super) async fn request(&self,method:&str,params:V,id:u32)->Option<V>{
        let body=json!({"jsonrpc":"2.0","id":id,"method":method,"params":params});
        let reply=self.client.post(self.url.clone()).headers(self.h.clone()).json(&body).send().await.ok()?;
        if !reply.status().is_success(){return None}
        let message=stream::for_id(reply,id).await?;
        if message["id"]!=id||message["jsonrpc"]!="2.0"||!message["error"].is_null(){return None}
        Some(message.get("result")?.clone())
    }
}

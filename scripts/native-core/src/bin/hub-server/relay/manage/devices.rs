use super::*;
use reqwest::Method;
fn enabled(h:&Hub)->Result<Arc<Config>,Fail>{
    let (c,_)=h.relay.snapshot().ok_or_else(unavailable)?;
    if !c.enabled{return Err(error(Code::CONFLICT,"릴레이를 먼저 켜세요."))}
    Ok(c)
}
pub async fn pair(State(h):State<Hub>,headers:HeaderMap,Json(input):Json<Value>)->Reply{
    let _guard=lock(&h,&headers)?;
    let c=enabled(&h)?;
    let role=match input.get("role"){
        None=>"readonly",Some(v) if v=="full"=>"full",Some(v) if v=="readonly"=>"readonly",
        _=>return Err(invalid()),
    };
    let label:String=input["label"].as_str().map(str::trim).filter(|s|!s.is_empty())
        .unwrap_or("외부 기기").chars().take(40).collect();
    let body=json!({"hubId":c.id,"label":label,"role":role});
    let d=remote::fetch(&c,Method::POST,"pair-code",Some(body)).await.ok_or_else(failed)?;
    let path=d["pairPath"].as_str().ok_or_else(failed)?;
    if !path.starts_with('/')||path.starts_with("//")||path.contains('\\')||path.len()>512
        ||path.chars().any(|v|v.is_control()||v.is_whitespace()){return Err(failed())}
    let url=format!("{}{path}",c.base);
    let parsed=reqwest::Url::parse(&url).map_err(|_|failed())?;
    if !parsed.as_str().starts_with(&format!("{}/",c.base)){return Err(failed())}
    let code=d["code"].as_str().filter(|s|!s.is_empty()&&s.len()<=64).ok_or_else(failed)?;
    let link=url.clone();
    let qr=tokio::task::spawn_blocking(move||super::super::qr::image(&link)).await.ok().flatten().ok_or_else(failed)?;
    Ok(Json(json!({"ok":true,"code":code,"expiresAt":d["expiresAt"].as_u64(),"pairUrl":url,"qrDataUrl":qr})))
}
pub async fn revoke(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    let _guard=lock(&h,&headers)?;
    let c=enabled(&h)?;
    let id=q.get("id").filter(|v|remote::device_id(v)).ok_or_else(invalid)?;
    remote::fetch(&c,Method::DELETE,&format!("devices/{}/{id}",c.id),None).await.ok_or_else(failed)?;
    crate::push::revoke_replies(Some(id));
    Ok(Json(json!({"ok":true})))
}

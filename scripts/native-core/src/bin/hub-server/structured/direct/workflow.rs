use super::*;
use hmac::{Hmac,KeyInit,Mac};
use subtle::ConstantTimeEq;
static USED:LazyLock<Mutex<HashMap<[u8;32],u64>>>=LazyLock::new(Mutex::default);
const DENIED:Fail=(Code::FORBIDDEN,"로컬 AI Relay의 요청과 참여 설정을 확인하세요.");

fn verify(headers:&HeaderMap,b:&V,token:&str)->Result<()>{
    local(headers)?;
    let key=headers.get("x-token").ok_or(DENIED)?;
    let sig=headers.get("x-relay-workflow").ok_or(DENIED)?;
    let id=text(&b["workflowId"]);
    let issued=b["issuedAt"].as_u64().ok_or(DENIED)?;
    let t=now();
    if token.is_empty()||headers.contains_key("origin")||headers.get_all("x-relay-workflow").iter().count()!=1||
        !bool::from(key.as_bytes().ct_eq(token.as_bytes()))||sig.as_bytes().len()!=64||
        id.len()!=36||!id.bytes().all(|c|c==b'-'||c.is_ascii_hexdigit()&&!c.is_ascii_uppercase())||
        issued.abs_diff(t)>60_000||b["caller"]!="ai"||b["allowReadTools"]!=false||
        b.get("stream").is_some_and(|v|v!=false)||b.get("depth").is_some_and(|v|v!=0)||
        !b.as_object().is_some_and(|o|o.keys().all(|k|matches!(k.as_str(),"question"|"agent"|"caller"|
            "allowReadTools"|"stream"|"workflowId"|"issuedAt"|"depth"))){return Err(DENIED)}
    let msg=json!(["relay-workflow-v1",id,issued,b["agent"],b["question"]]);
    let mut mac=Hmac::<sha2::Sha256>::new_from_slice(token.as_bytes()).map_err(|_|DENIED)?;
    mac.update(msg.to_string().as_bytes());
    let hash:[u8;32]=mac.finalize().into_bytes().into();
    let expected:String=hash.iter().map(|x|format!("{x:02x}")).collect();
    if !bool::from(sig.as_bytes().ct_eq(expected.as_bytes())){return Err(DENIED)}
    let mut used=USED.lock().map_err(|_|IO)?;
    used.retain(|_,until|*until>=t);
    if used.len()>=2048||used.insert(hash,issued+60_000).is_some(){return Err(CONFLICT)}
    Ok(())
}

pub(super) async fn run(h:Hub,headers:HeaderMap,b:V)->Result<V>{
    if text(&b["question"]).trim().is_empty()||text(&b["question"]).chars().count()>6000{return Err(DENIED)}
    verify(&headers,&b,&h.auth.token)?;
    let query=crate::dashboard::home::delegation::workflow(&h,&b).await.map_err(|c|(c,DENIED.1))?;
    let token=h.auth.token.clone();
    let call=spawn_blocking(move||request::prepare(query,&token,None,true)).await.map_err(|_|IO)??;
    jobs::run(h,&call).await;
    let row=call.view()?;
    Ok(json!({"ok":row["ok"],"reply":row["reply"],"error":row["error"]}))
}

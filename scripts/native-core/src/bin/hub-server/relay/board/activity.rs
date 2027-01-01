use super::*;
use crate::{sessions::disk::File,schedule::storage::digest};
mod state;
pub(super) use state::select;
mod sync;
mod inbox;
mod publish;
mod issue;
pub(crate) mod monitor;
mod cards;
mod follow;
mod poll;
pub(crate) use poll::start;
fn text(v:&V)->&str{v.as_str().unwrap_or("")}
fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
fn id(v:&V)->bool{text(v).len()<=100&&crate::relay::remote::device_id(text(v))}
fn bad(msg:&str)->Fail{error(Code::BAD_REQUEST,msg)}
fn io()->Fail{error(Code::SERVICE_UNAVAILABLE,"CHBook 수신 기록을 확인하세요.")}
fn network()->Fail{error(Code::BAD_GATEWAY,"CHBook 연결 상태와 게시 여부를 확인하세요.")}
async fn current()->Result<V,Fail>{
    let mut c=settings::load().await.ok_or_else(unavailable)?;
    adapter::apply(&mut c).ok_or_else(invalid)?;
    Ok(c)
}
// Diagnostics opt in separately from local draft generation. Never include files or host details.
pub(crate) async fn report(h:&HeaderMap,title:&str,note:&str)->Option<V>{
    let _guard=lock(h).ok()?;
    let mut c=current().await.ok()?;
    if text(&c["url"]).is_empty()||text(&c["displayName"]).trim().is_empty()||!settings::valid(&c["hubId"]){
        return None
    }
    for k in ["pcName","envSummary","sessionLabel"]{c[k]=json!("")}
    let safe=|s:&str,n|s.lines().map(|line|if publish::private(line){"[민감 정보 숨김]"}else{line})
        .collect::<Vec<_>>().join("\n").chars().take(n).collect::<String>();
    let row=json!({"channel":"env-issues","agent":"human","tags":["hub-agent"],
        "title":safe(title,60),"body":safe(note,1500)});
    publish::send(publish::prepare(&c,None,row).ok()?).await.ok()
}
pub async fn get(h:HeaderMap)->Reply{
    local(&h)?;
    let (_,data)=state::load(&current().await?).await?;
    Ok(Json(state::view(data)))
}
pub async fn post(axum::extract::State(hub):axum::extract::State<crate::Hub>,h:HeaderMap,Json(b):Json<V>)->Reply{
    let _guard=lock(&h)?;
    let c=current().await?;
    let (file,mut data)=state::load(&c).await?;
    let action=text(&b["action"]);
    if !matches!(action,"read"|"options"|"register")&&(c["url"]==""||text(&c["displayName"]).trim().is_empty()){
        return Err(bad("CHBook 연결 주소와 이름을 확인하세요."))
    }
    match action{
        "read" if id(&b["id"])=>{
            for k in ["issues","inbox"]{
                for r in data[k].as_array_mut().unwrap(){
                    if r["id"]==b["id"]{r["unread"]=json!(false)}
                }
            }
        }
        "options"=>cards::options(&mut data,&b).await?,
        "register"=>{
            let k=if rows(&data["inbox"]).iter().any(|r|r["id"]==b["id"]){"inbox"}else{"issues"};
            let r=data[k].as_array_mut().unwrap().iter_mut().find(|r|id(&b["id"])&&r["id"]==b["id"])
                .ok_or_else(||bad("수신 기록이 없습니다."))?;
            cards::link(&hub,r,text(&b["project"])).await?;
        }
        "sync"=>return poll::update(&hub,&c,file,data,true).await,
        "retry-reply" if data["options"]["report"]==true&&data["options"]["receive"]==true=>{
            let r=data["inbox"].as_array_mut().unwrap().iter_mut().find(|r|r["id"]==b["id"]&&
                r["pendingReply"].is_string()&&r["resolved"]!=true&&r["missing"].as_i64().unwrap_or(0)>=2&&
                r["attempts"].as_i64().unwrap_or(0)>=3).ok_or_else(||bad("먼저 게시 여부를 동기화하세요."))?;
            r["attempts"]=json!(0);
            return poll::update(&hub,&c,file,data,true).await
        }
        "share"=>return issue::share(&c,file,data,&b["id"]).await,
        "reply"|"issue"|"request"|"note"=>{
            publish::manual(&c,&b).await?;
            data["error"]=json!("");
            return Ok(Json(state::view(data)))
        }
        _=>return Err(bad("지원하지 않는 CHBook 요청입니다."))
    }
    state::save(file,data).await
}

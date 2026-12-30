use super::*;
use std::{path::Path,collections::HashSet};
use crate::llm::store;
mod settings;
mod state;
mod bot;
mod inbox;
mod watch;

const BAD:&str="Telegram 설정 및 승인한 사용자 ID를 확인하세요.";
const FAIL:&str="Telegram 연결을 확인하세요.";
fn user(v:&V)->Option<i64>{
    v.as_i64().or_else(||text(v).parse().ok()).filter(|n|*n>0)
}
fn read(p:&Path)->Result<(Option<Vec<u8>>,V)>{
    let b=store::read(p,1024*1024)?;
    let v=if let Some(raw)=&b{
        serde_json::from_slice(raw.strip_prefix(b"\xef\xbb\xbf").unwrap_or(raw)).map_err(|_|BAD)?
    }else{json!({})};
    if !v.is_object(){return Err(BAD.into())}
    Ok((b,v))
}
struct Bridge<'a>{
    hub:&'a Client,
    cfg:settings::Settings,
    root:PathBuf,
    http:reqwest::Client,
    state:state::Data,
}
pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    if a.has("dry"){
        print(&json!({"local":c.local_primary(),"mode":"private","commands":inbox::COMMANDS,"network":false}));
        return Ok(())
    }
    if !c.local_primary(){return Err("기본 로컬 허브에서만 사용할 수 있습니다.".into())}
    if matches!(a.pos(1),"status"|""){
        let v=c.get("/api/overview").await?;
        print(&v["pluginState"]["telegram"]);
        return Ok(())
    }
    if a.pos(1)!="bridge"||!c.term.is_empty(){return Err("이 PC의 독립 터미널에서 ccd telegram bridge로 실행하세요.".into())}
    let root=store::root()?;
    let cfg=settings::load(&root)?;
    let _guard=state::lease(&root)?;
    let state=state::Data::load(&root)?;
    let http=bot::client(&cfg)?;
    let mut b=Bridge{hub:c,cfg,root,http,state};
    b.call("getMe",json!({})).await?;
    println!("Telegram 브리지 실행 중 · 허용된 개인 채팅만 수신합니다.");
    loop{
        if b.poll().await.is_err(){
            eprintln!("Telegram 처리 실패 · 5초 후 다시 확인합니다.");
            tokio::time::sleep(Duration::from_secs(5)).await;
        }
    }
}

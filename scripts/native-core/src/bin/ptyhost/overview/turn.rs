use crate::state::Term;
use serde_json::{Value as V,json};
use std::sync::LazyLock;
use tokio::sync::broadcast;

pub(crate) static SIGNAL:LazyLock<broadcast::Sender<String>>=LazyLock::new(||broadcast::channel(64).0);

// Called only after a successful PTY write, including drain and send-now.
// Do not transmit the prompt, the folder or any terminal contents.
pub(crate) fn submitted(t:&Term,b:&V){
    if SIGNAL.receiver_count()==0||b["submit"]!=true||b["nativeSlash"]==true||
        b["interactiveReply"]==true||b["replyId"].is_string()||b["expectedApprovalId"].is_string()||
        !matches!(t.agent(),"claude"|"codex"|"agy"|"cursor"|"cursor-agent")||t.meta["projectTask"].is_object()||t.meta["operator"]==true||
        t.meta["remoteRun"].is_object()||t.meta["appId"].is_string(){return}
    let Some(body)=b["text"].as_str().map(str::trim)else{return};
    if body.is_empty()||body.starts_with('/')||b["deliveryId"].as_str().is_some_and(|id|id.starts_with("card-")){return}
    let id=b["_queueId"].as_str().or_else(||b["id"].as_str()).unwrap_or_default();
    if !id.starts_with("delivery-"){return}
    let data=json!({"id":t.id,"startedAt":t.started,"sessionId":t.meta["sessionId"],"at":t.write});
    let _=SIGNAL.send(format!("turn {data}"));
}

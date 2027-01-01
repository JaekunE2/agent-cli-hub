use serde_json::Value;
use axum::extract::ws::{WebSocket,Message};

pub(super) struct Part{pub msg:Value,pub through:Option<u64>}
fn text(v:&Value)->Option<&str>{
    if v["type"]!="input"{return None}
    v["data"].as_str().filter(|s|!s.is_empty()&&s.len()<=256&&!s.chars().any(char::is_control))
}
fn push(parts:&mut Vec<Part>,msg:Value){
    let through=msg["seq"].as_u64();
    if let Some(last)=parts.last_mut().filter(|last|
        through.is_some()&&last.through.and_then(|n|n.checked_add(1))==through){
        if let (Some(a),Some(b))=(text(&last.msg),text(&msg)){
            if a.len()+b.len()<=256{
                last.msg["data"]=format!("{a}{b}").into();
                last.through=through;
                return
            }
        }
    }
    parts.push(Part{msg,through});
}

// Batch only complete frames that are already queued. Never wait for another key.
pub(super) async fn ready(socket:&mut WebSocket,first:&str,mut seq:Option<u64>)->Option<Vec<Part>>{
    let mut parts=Vec::new();
    let mut bytes=first.len();
    let mut accept=|v:Value|{
        if let Some(n)=seq.as_mut().filter(|_|v["type"]=="input"&&v.get("seq").is_some()){
            if v["seq"]!=*n+1{return}
            *n+=1;
        }
        push(&mut parts,v)
    };
    if let Ok(v)=serde_json::from_str(first){accept(v)}
    for _ in 0..15{
        if bytes>=65536{break}
        tokio::select!{
            biased;
            frame=socket.recv()=>match frame{
                Some(Ok(Message::Text(s)))=>{
                    bytes+=s.len();
                    if let Ok(v)=serde_json::from_str(&s){accept(v)}
                }
                Some(Ok(Message::Ping(_)|Message::Pong(_)))=>{},
                _=>return None
            },
            _=std::future::ready(())=>break
        }
    }
    Some(parts)
}

#[test]
fn viewer_batch_groups_a_buffered_paste_before_enter(){
    let mut parts=vec![];
    for (i,ch) in "git status 한글\r".chars().enumerate(){
        push(&mut parts,serde_json::json!({"type":"input","seq":i+1,"data":ch.to_string()}));
    }
    assert_eq!(parts.len(),2);
    assert_eq!(parts[0].msg["data"],"git status 한글");
    assert_eq!(parts[1].msg["data"],"\r");
    assert_eq!(parts[1].through,Some(14));
}

#[test]
fn viewer_batch_preserves_controls_and_sequence(){
    let mut parts=vec![];
    for (seq,data) in [(1,"한"),(2,"글"),(3,"\r"),(4,"x"),(6,"y"),(7,"\x1b[A")]{
        push(&mut parts,serde_json::json!({"type":"input","seq":seq,"data":data}))
    }
    assert_eq!(parts.len(),5);
    assert_eq!(parts[0].msg["data"],"한글");
    assert_eq!(parts[0].through,Some(2));
    assert_eq!(parts[1].msg["data"],"\r");
}

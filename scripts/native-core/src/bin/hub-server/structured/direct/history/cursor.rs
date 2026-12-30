use super::*;
use std::collections::VecDeque;

struct Cursor {rev:String,scope:String,sizes:Vec<(usize,usize)>}
static RECENT:Mutex<VecDeque<Cursor>>=Mutex::new(VecDeque::new());
pub fn update(scope:String,rev:String,q:Params,mut list:Vec<V>)->Result<V> {
    let seen=q.get("directRev").map_or("",String::as_str);
    let mut replies=vec![];
    for r in list.iter_mut().filter(|r|r["status"]=="running"){
        replies.push(r["reply"].take());
    }
    let sizes:Vec<_>=replies.iter().map(|v|(text(v).len(),text(v).encode_utf16().count())).collect();
    let mut result=json!({"ok":true,"directRev":rev});
    if !replies.is_empty() && q.get("directMode").is_some_and(|v|v=="delta") {
        let mut recent=RECENT.lock().map_err(|_|IO)?;
        if let Some(last)=recent.iter().find(|i|i.rev==seen && i.scope==scope) {
            let mut parts=vec![];
            let live=list.iter().filter(|r|r["status"]=="running");
            for ((r,v),&(pos,offset)) in live.zip(&replies).zip(&last.sizes){
                if let Some(delta)=text(v).get(pos..).filter(|s|!s.is_empty()){
                    parts.push(json!({"jobId":r["jobId"],"offset":offset,"text":delta}));
                }
            }
            result["directDelta"]=json!({"base":seen,"parts":parts});
        }
        recent.retain(|c|c.rev!=rev);
        recent.push_back(Cursor{rev,scope,sizes});
        if recent.len()>48{recent.pop_front();}
    }
    if result["directDelta"].is_null(){
        for (r,v) in list.iter_mut().filter(|r|r["status"]=="running").zip(replies){r["reply"]=v}
        result["directCalls"]=V::Array(list);
    }
    Ok(result)
}

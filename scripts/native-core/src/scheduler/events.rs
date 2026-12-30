use super::*;
use sha2::{Digest,Sha256};
#[path="events/observe.rs"] mod observe;
pub use observe::files;
fn digest(value:&str)->String{
    Sha256::digest(value.as_bytes())[..12].iter().map(|b|format!("{b:02x}")).collect()
}
pub fn poll(b:&V)->Result<V>{
    let t=&b["trigger"];
    let event=text(&t["event"]);
    let initial=b["initial"]==true;
    let follow=links::linked(t);
    let values=if follow{observe::parents(b)?}else{rows(&b["values"]).to_vec()};
    let previous=rows(&b["seen"]);
    let mut known:HashSet<_>=previous.iter().map(text).collect();
    let ids:Vec<_>=values.iter().map(|v|digest(text(v))).collect();
    let mut pending=rows(&b["pending"]).to_vec();
    let mut out=json!({});
    if initial&&follow{pending.clear()}
    if !initial&&b["seen"].is_array(){
        if event=="chbook"||follow{
            let current:HashSet<_>=values.iter().map(text).collect();
            pending.retain(|v|current.contains(text(v)))
        }
        pending.extend(values.iter().zip(&ids).filter(|(_,id)|!known.contains(id.as_str())).map(|(v,_)|v.clone()));
        let busy=rows(&b["runs"]).iter().any(|r|r["scheduleId"]==b["id"]&&
            ((!rows(&b["pending"]).is_empty()&&(r["status"]=="queued"||occupied(r)))||
            (b["overlap"]=="queue"&&r["status"]=="queued")));
        if !pending.is_empty()&&!busy{
            let mut size=0;
            let mut count=0;
            for v in &pending{
                size+=v.to_string().len()+1;
                if count>0&&(follow||size>8192){break}
                count+=1;
            }
            if follow{out["parentRunId"]=pending[0].clone()}
            let entries:Vec<_>=pending.drain(..count).collect();
            out["eventData"]=json!({"event":event,"count":count,"entries":entries})
        }
    }
    if !pending.is_empty(){out["pending"]=json!(pending)}
    if !initial&&matches!(event,"agent"|"error"|"gpu"|"issues"|"mrs"|"chbook"){
        let mut seen=previous.to_vec();
        for id in &ids{if known.insert(id.as_str()){seen.push(json!(id))}}
        seen.drain(..seen.len().saturating_sub(2000));
        out["seen"]=V::Array(seen);
    }else{out["seen"]=json!(ids)}
    Ok(out)
}

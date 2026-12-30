use super::*;
mod run;
use std::collections::HashSet;
pub fn read(state:&State,b:&Value)->Reply{
    if let Some(id)=b.get("observeRun"){return run::observe(state,id)}
    let invalid=||fail(400,"Invalid session selection");
    let Some(ids)=b["sessions"].as_array()else{return invalid()};
    if ids.is_empty()||ids.len()>200{return invalid()}
    let mut wanted=HashSet::new();
    for v in ids{
        let Some(id)=v.as_str()else{return invalid()};
        if id.is_empty()||id.encode_utf16().count()>512{return invalid()}
        wanted.insert(id);
    }
    let mut terms=Vec::new();
    let observe=b.get("observeTerm");
    let selected:Box<dyn Iterator<Item=_>+'_>=if let Some(id)=observe{
        let Some(id)=id.as_str().filter(|id|!id.is_empty()&&ids.len()==1)else{return invalid()};
        Box::new(state.terms.get(id).into_iter())
    }else{Box::new(state.terms.values())};
    for t in selected{
        let m=&t.meta;
        if t.exited.is_some()||!wanted.contains(m["sessionId"].as_str().unwrap_or_default()){continue}
        let mut meta=json!({});
        for k in ["agent","sessionId","accountId","cwd","status","turnEndedAt","turnStoppedAt",
            "turnAborted","operator","needsInput"]{meta[k]=m[k].clone()}
        for k in ["remoteRun","hibernation","startupBlock"]{
            if !m[k].is_null(){meta[k]=json!(true)}
        }
        meta["account"]=json!({"id":m["account"]["id"]});
        let mut row=json!({"id":t.id,"pid":t.pid,"startedAt":t.started,"meta":meta});
        if observe.is_some(){
            for key in ["model","effort"]{row["meta"][key]=m[key].clone()}
            let receipt=&m["scheduleReceipt"];
            row["meta"]["scheduleReceipt"]=json!({"runId":receipt["runId"],"at":receipt["at"],"ok":receipt["ok"]});
            row["lastInputAt"]=json!(t.write);
            row["lastOutputAt"]=json!(t.output_at);
        }
        terms.push(row);
    }
    (200,json!({"pid":std::process::id(),"runtime":"rust","observed":observe.is_some(),"terms":terms}))
}

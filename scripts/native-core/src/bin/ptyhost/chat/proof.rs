use super::*;
use std::{collections::VecDeque,sync::Mutex};
struct Receipt{key:String,proof:String,terminal:String,session:V,generation:u64,started:u64}
// Only the host that accepted this exact delivery can resolve a missing server receipt.
static ACCEPTED:Mutex<VecDeque<Receipt>>=Mutex::new(VecDeque::new());
pub(super) fn remember(t:&Term,b:&V,key:&str){
    let Some(proof)=b["_proof"].as_str().filter(|p|p.len()==64)else{return};
    let Ok(mut records)=ACCEPTED.lock()else{return};
    if records.len()>=512{records.pop_front();}
    records.push_back(Receipt{key:key.into(),proof:proof.into(),terminal:t.id.clone(),generation:t.generation,
        session:t.meta["sessionId"].clone(),started:t.started});
}
pub(super) fn probe(host:&Host,b:&V)->Reply{
    let (Some(id),Some(proof))=(b["_queueId"].as_str(),b["_proof"].as_str())else{return changed()};
    let Ok(state)=host.state.lock()else{return changed()};
    let Ok(records)=ACCEPTED.lock()else{return changed()};
    let Some(saved)=records.iter().rev().find(|r|r.key==id&&r.proof==proof)else{return changed()};
    let Some(t)=state.terms.get(&saved.terminal)else{return changed()};
    if t.started!=saved.started||t.generation!=saved.generation||t.meta["sessionId"]!=saved.session{return changed()}
    queue::probe(t,&b["_queueId"])
}


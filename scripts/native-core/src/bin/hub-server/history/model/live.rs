use super::{Hint,V};
use crate::history::{catalog,files,policy};

pub(crate) fn annotate(terms:&mut [V]){
    let blocked=std::cell::LazyCell::new(||{
        let mut hidden=policy::hidden()?;
        hidden.extend(policy::archived()?);
        Some(hidden)
    });
    update(terms,|id,agent|{
        if blocked.as_ref()?.contains(id){return None}
        catalog::live_model(id,agent)
    })
}

fn session(t:&V)->Option<&str>{
    let id=t["sessionId"].as_str()?;
    (files::valid(id)&&t["exited"].is_null()&&t["remoteRun"]!=true&&t["hibernation"]!=true
        &&t["restoring"]!=true&&matches!(t["agent"].as_str(),Some("codex"|"claude"|"agy"))).then_some(id)
}

// A recent row may use a single active terminal with the same session and agent.
pub(in crate::history) fn active(terms:&mut [V])->std::collections::HashMap<&str,&V>{
    annotate(terms);
    let mut seen=std::collections::HashSet::new();
    let mut out=std::collections::HashMap::new();
    for t in terms.iter(){
        let Some(id)=session(t)else{continue};
        if seen.insert(id){out.insert(id,t);}else{out.remove(id);}
    }
    out
}

// Only mutate the response copy, never launch settings or PTY metadata.
pub(super) fn update(terms:&mut [V],read:impl Fn(&str,&str)->Option<Hint>){
    let mut counts=std::collections::HashMap::new();
    for id in terms.iter().filter_map(session){*counts.entry(id.to_owned()).or_insert(0usize)+=1;}
    for t in terms{
        if t["modelObserved"]!=true{
            let candidate=session(t).and_then(|id|{
                let started=t["startedAt"].as_u64()?;
                if started==0||counts.get(id)!=Some(&1){return None}
                let hint=read(id,t["agent"].as_str()?)?;
                (hint.at? >= started).then_some(hint)
            });
            if let Some(hint)=candidate{hint.apply(t)}
        }
        if let Some(fields)=t.as_object_mut(){
            fields.remove("modelObserved");
            fields.remove("effortObserved");
        }
    }
}

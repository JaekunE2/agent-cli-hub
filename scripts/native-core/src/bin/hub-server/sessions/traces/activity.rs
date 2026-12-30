use super::*;
pub(super) fn rows(events:&[V],remote:bool)->(Vec<V>,Vec<V>){
    let mut files:HashMap<&str,(u64,u64,u64)>=HashMap::new();
    let mut agents=vec![];
    let mut seen=HashSet::new();
    for e in events{
        let tool=text(&e["tool"]).to_ascii_lowercase();
        let target=text(&e["target"]);
        let ts=e["ts"].as_u64().unwrap_or_default();
        let called=|names:&[&str]|names.iter().any(|s|tool.contains(*s));
        let edited=called(&["edit","write","patch","create","delete","mv","cp"]);
        if (edited||called(&["read","view","grep","glob","notebook","cat","sed"]))&&
            target.contains(['/','\\','.'])&&!target.contains(['<','>','|','*']){
            let v=files.entry(target).or_default();
            let n=e["count"].as_u64().unwrap_or(1);
            if edited{v.1+=n}else{v.0+=n}
            v.2=v.2.max(ts);
        }
        let sub=text(&e["subagentId"]);
        if !sub.is_empty()||matches!(tool.as_str(),"agent"|"task"|"invoke_subagent"|"spawn_agent"|"swarm"){
            let key=if sub.is_empty(){format!("{tool}:{target}:{ts}")}else{sub.into()};
            if !seen.insert(key.clone()){continue}
            let id=if remote{format!("agent-{}",agents.len()+1)}else{key};
            let desc=if remote||target.is_empty(){text(&e["tool"])}else{target};
            agents.push(json!({"id":id,"tool":e["tool"],"description":desc,"ts":ts,"status":e["status"]}))
        }
    }
    let mut files:Vec<_>=files.into_iter().collect();
    files.sort_by_key(|(p,(_,_,at))|(std::cmp::Reverse(*at),*p));
    let visited=files.into_iter().take(80).enumerate().map(|(i,(p,(reads,edits,at)))|{
        let path=if remote{format!("파일 {}",i+1)}else{p.to_owned()};
        json!({"path":path,"reads":reads,"edits":edits,"lastAt":at})
    }).collect();
    agents.drain(..agents.len().saturating_sub(30));
    (visited,agents)
}

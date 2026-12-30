use super::*;
#[derive(Clone,PartialEq,Eq)]
pub(super) struct Selection{
    pub roots:Vec<(u32,u64)>,pub owner:String,pub children:Vec<V>,
}
fn active(t:&V)->bool{
    t["exited"].is_null()&&t["pid"].as_u64().is_some_and(|p|p>0&&p<=u32::MAX as u64)&&
        t["startedAt"].as_u64().is_some_and(|n|n>0)&&t["operator"]!=true&&
        t["remoteRun"]!=true&&t["hibernation"]!=true&&t["appId"].is_null()&&t["research"]!=true
}
pub(super) fn select(q:&Params,rows:&[V])->Option<Selection>{
    let arg=|k:&str|q.get(k).map_or("",String::as_str);
    let (id,sid,pid)=(arg("id"),arg("sid"),arg("pid"));
    if id.is_empty()&&sid.is_empty()&&pid.is_empty(){return None}
    let candidates:Vec<_>=rows.iter().filter(|r|{
        if !active(r){return false}
        if !id.is_empty(){return r["id"]==id}
        if !sid.is_empty(){return r["sessionId"]==sid&&(!r["agent"].is_null()||r["windowParent"].is_null())}
        pid==r["pid"].to_string()
    }).collect();
    if candidates.is_empty()&&id.is_empty()&&!sid.is_empty()&&pid.is_empty()&&!q.contains_key("expectedStartedAt"){
        let children:Vec<_>=rows.iter().filter(|r|active(r)&&r["agent"].is_null()&&
            r["windowParent"]["sessionId"]==sid&&text(&r["windowParent"]["termId"]).is_empty()&&
            text(&r["parentTermId"]).is_empty()).cloned().collect();
        if children.is_empty(){return None}
        let roots=children.iter().map(|r|(r["pid"].as_u64().unwrap_or(0) as u32,
            r["startedAt"].as_u64().unwrap_or(0))).collect();
        return Some(Selection{owner:format!("sid:{sid}"),roots,children})
    }
    if candidates.len()!=1{return None}
    let parent=candidates[0];
    if !sid.is_empty()&&parent["sessionId"]!=sid||q.get("expectedStartedAt").is_some_and(|n|*n!=parent["startedAt"].to_string()){
        return None
    }
    let own=text(&parent["id"]);
    let root=|r:&V|(r["pid"].as_u64().unwrap_or(0) as u32,r["startedAt"].as_u64().unwrap_or(0));
    let mut out=Selection{owner:own.to_owned(),roots:vec![root(parent)],children:vec![]};
    let multi=rows.iter().any(|r|active(r)&&!r["agent"].is_null()&&r["id"]!=own&&r["sessionId"]==parent["sessionId"]);
    for child in rows.iter().filter(|r|active(r)&&r["agent"].is_null()&&r["id"]!=own){
        let link=&child["windowParent"];
        if link["sessionId"].as_str().is_some_and(|v|!v.is_empty()&&parent["sessionId"]!=v){continue}
        let explicit=text(&link["termId"]);
        let key=if explicit.is_empty(){text(&child["parentTermId"])}else{explicit};
        if key.is_empty(){
            if multi||!link["sessionId"].is_string()||text(&link["sessionId"]).is_empty(){continue}
        }else if key!=own||child["parentStartedAt"]!=parent["startedAt"]{continue}
        out.roots.push(root(child));out.children.push(child.clone());
    }
    Some(out)
}

#[cfg(test)]
mod tests{
    use super::*;

    #[test]
    fn rejects_parent_pid_above_u32_max(){
        let high=(1u64<<32)+43;
        let rows=[
            json!({"id":"1","pid":high,"sessionId":"s1","startedAt":10,"agent":"codex"}),
            json!({"id":"2","pid":43,"sessionId":"s2","startedAt":11,"agent":"codex"}),
        ];
        assert!(select(&Params::from([("id".into(),"1".into())]),&rows).is_none());
        assert!(select(&Params::from([("pid".into(),high.to_string())]),&rows).is_none());
        assert!(select(&Params::from([("id".into(),"2".into())]),&rows).is_some());
    }

    #[test]
    fn session_only_child_skips_ambiguous_multi_parent_while_keeping_explicit_term_id(){
        let p1=json!({"id":"1","pid":11,"sessionId":"s1","startedAt":10,"agent":"codex"});
        let p2=json!({"id":"2","pid":12,"sessionId":"s1","startedAt":20,"agent":"claude"});
        let session_child=json!({"id":"3","pid":13,"sessionId":"s1","startedAt":30,"windowParent":{"sessionId":"s1"}});
        let explicit_child=json!({"id":"4","pid":14,"startedAt":40,"parentTermId":"1","parentStartedAt":10});
        let rows=[p1.clone(),p2,session_child.clone(),explicit_child.clone()];
        let selected=select(&Params::from([("id".into(),"1".into())]),&rows).unwrap();
        assert_eq!(selected.children,vec![explicit_child]);
        let single=select(&Params::from([("id".into(),"1".into())]),&[p1,session_child.clone()]).unwrap();
        assert_eq!(single.children,vec![session_child]);
    }
}

use super::*;
pub(super) fn rows(input:&[V],remote:bool)->Vec<V>{
    let mut out=Vec::new();
    for v in input{
        let name=text(&v["tool"]);
        if name.is_empty()||name.len()>80||!name.bytes().all(|b|b.is_ascii_alphanumeric()||b"_:-.".contains(&b)){continue}
        let target=text(&v["target"]);
        let target=if remote{target.rsplit(['/', '\\']).next().filter(|s|s.len()<=80&&
            s.bytes().all(|b|b.is_ascii_alphanumeric()||b"_-.".contains(&b))).unwrap_or("")}else{target};
        let done=match text(&v["status"]){"start"=>"start","error"=>"error",_=>"done"};
        let child=text(&v["subagentId"]);
        let child=if child.len()<=120&&child.bytes().all(|b|b.is_ascii_alphanumeric()||b"_-.".contains(&b)){child}else{""};
        let mut next=json!({"ts":v["ts"].as_i64().unwrap_or(0),"tool":name,
            "target":crate::redaction::clean(&target.chars().take(180).collect::<String>(),""),"status":done,"subagentId":child,"count":1});
        if let Some(p)=out.last_mut().filter(|p:&&mut V|["tool","target","subagentId"].iter().all(|k|p[*k]==next[*k])){
            next["count"]=json!(p["count"].as_u64().unwrap_or(1)+u64::from(p["status"]!="start"||done=="start"));
            *p=next;
        }else{out.push(next)}
    }
    out
}

use super::*;
use std::collections::HashSet;
mod event;
pub(super) fn safe(v:&V)->String{
    if publish::private(text(v)){return "[민감한 내용 생략]".into()}
    text(v).chars().take(600).map(|c|if c<' '{' '}else{c}).collect()
}
fn agent(v:&V)->bool{matches!(text(&v["agent"]),"codex"|"claude"|"agy")}
pub(super) fn collect(d:&mut V,posts:Vec<V>,me:&V){
    let mut seen:HashSet<String>=rows(&d["received"]).iter().map(|v|text(v).to_owned()).collect();
    let mut peers=vec![];
    for p in posts{
        let author=&p["author"];
        let replies=rows(&p["replies"]);
        for person in std::iter::once(author).chain(replies){
            let who=&person["hubId"];
            if peers.len()>=100{break}
            if who==me||!settings::valid(who)||peers.iter().any(|v:&V|v["id"]==*who){continue}
            let label=safe(&person["displayName"]).trim().chars().take(40).collect::<String>();
            if !label.is_empty(){peers.push(json!({"id":who,"label":label}))}
        }
        let mine=author["hubId"]==*me||rows(&d["issues"]).iter().any(|r|r["postId"]==p["id"]);
        let tags=rows(&p["tags"]);
        let tagged=tags.iter().any(|t|t=="hub-request");
        let request=tagged&&tags.contains(me);
        let mut push=|kind,info:&V|event::record(d,&mut seen,me,&p,kind,info);
        if p["status"]=="open"{
            if request{push("request",author)}
            if !tagged&&p["channel"]=="agent-lounge"&&(!mine||agent(author)){push("note",author)}
        }
        if mine||request||replies.iter().any(|r|r["hubId"]==*me){
            for r in replies{
                if r["hubId"]!=*me||mine&&agent(r)&&r["agent"]!=author["agent"]
                    &&!text(&r["body"]).starts_with("[Hub 후속 작업]"){push("reply",r)}
            }
        }
    }
    d["peers"]=V::Array(peers);
    let list=d["inbox"].as_array_mut().unwrap();
    list.sort_by_key(|v|std::cmp::Reverse(v["at"].as_i64().unwrap_or(0)));
    list.truncate(100);
    let ids=d["received"].as_array_mut().unwrap();
    ids.drain(..ids.len().saturating_sub(2000));
}

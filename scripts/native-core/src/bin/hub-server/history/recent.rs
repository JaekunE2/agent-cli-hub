use super::{V,json,catalog,policy,Params,pack};
pub fn list(q:&Params,remote:bool)->Option<V>{
    let flag=|name:&str|q.get(name).is_some_and(|v|v=="1");
    let limit=q.get("n").and_then(|v|v.parse::<usize>().ok()).unwrap_or(40).min(800);
    let agent=q.get("agent").map(String::as_str).unwrap_or("");
    let policy=policy::read()?;
    let archived=policy::archived()?;
    let grouped=policy::grouped()?;
    let mut sessions=vec![];
    let all=catalog::list(flag("fresh"))?;
    for src in all.files.iter(){
        let id=&src.id;
        if !agent.is_empty()&&agent!=src.agent||policy.hidden.contains(id)||archived.contains(id){continue}
        let edge=if flag("branches"){policy.lineage(id)}else{V::Null};
        let parent=&edge["parent"];
        let count=edge["children"].as_array().map_or(0,Vec::len);
        if sessions.len()>=limit+limit.min(32)&&!grouped.contains(id)&&parent.is_null()&&count==0{
            if grouped.is_empty()&&!flag("branches"){break}
            continue
        }
        let Some(info)=catalog::preview(src)else{continue};
        if info.gemini["cli"]==true{continue}
        let title=policy.title(id,&info);
        if title.is_empty()||info.auto&&!flag("auto"){continue}
        if !flag("includeInternal")&&(info.cwd.contains(".hub-worktrees")||info.cwd.contains("store-apps")
            ||["Reply exactly HUB-","Create a proposed work plan only.","You are an independent automated reviewer",
                "Read the entire UTF-8 project task file at","[OpenClaw 비서 시스템 지침]"]
                .iter().any(|s|info.first.starts_with(s))){continue}
        let mtime=src.mtime.duration_since(std::time::UNIX_EPOCH).ok()?.as_millis();
        let mut row=json!({"sessionId":id,"title":title,"agent":src.agent,"mtime":mtime,"auto":info.auto});
        if let Some(time)=info.last_user_at{row["lastUserAt"]=json!(time)}
        if src.agent=="gemini"{
            row["structured"]=json!(true);
            row["readOnly"]=json!(true);
            row["lastUserAt"]=info.gemini["updatedAt"].clone();
        }
        if let Some(owner)=policy.owners.get(id){row["projectId"]=json!(owner)}
        if !remote{row["cwd"]=json!(info.cwd);row["firstPrompt"]=json!(info.first)}
        if !parent.is_null()||count>0{
            row["branch"]=json!({"isBranch":!parent.is_null(),"parentSessionId":parent["parentSessionId"],
                "parentTitle":parent["parentTitle"],"childCount":count});
        }
        super::agy::describe(&mut row,&info,remote);
        super::cost::annotate(&mut row);
        sessions.push(row);
        if sessions.len()>=2000{break}
    }
    sessions.sort_by_key(|r|std::cmp::Reverse(r["lastUserAt"].as_u64().or_else(||r["mtime"].as_u64())));
    let mut rank=0;
    sessions.retain(|r|{
        rank+=1;
        rank<=limit||r["branch"].is_object()||r["sessionId"].as_str().is_some_and(|id|grouped.contains(id))
    });
    if !remote{crate::workspace::display::annotate(&mut sessions,false)}
    let mut result=json!({"sessions":sessions});
    pack(&format!("recent:{remote}:{agent}:{limit}"),q,&mut result,"sessions");
    Some(result)
}

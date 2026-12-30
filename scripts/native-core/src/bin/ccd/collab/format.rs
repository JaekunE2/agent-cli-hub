use super::*;
pub(super) fn render(sub:&str,project:&str,v:&V){
    let count=|k:&str|list(&v[k]).len();
    match sub{
        "status"=>{
            let active=list(&v["messages"]).iter().filter(|m|matches!(text(&m["status"]),"delivered"|"manual_ack"|"in_progress"|"held")).count();
            println!("project={project} members={} active={active} notices={} claims={}",count("members"),count("notices"),v["claims"].as_object().map_or(0,|o|o.len()));
        }
        "graph"=>println!("nodes={} edges={} events={} recordedOnly={}",count("nodes"),count("edges"),count("timeline"),v["recordedOnly"]),
        "find"|"inbox"=>{
            if count("items")==0{println!("{}",if sub=="find"{"no matching collaborators"}else{"inbox empty"})}
            for row in list(&v["items"]){
                if sub=="find"{
                    println!("{} [{}:{}] task={} paths={}",text(&row["sessionId"]),text(&row["agent"]),text(&row["role"]),
                        text(&row["taskId"]),list(&row["writePaths"]).iter().map(text).collect::<Vec<_>>().join(","))
                }else{
                    println!("{} [{}] from={}:{} {} round={}/{}",text(&row["id"]),text(&row["status"]),text(&row["from"]["agent"]),
                        text(&row["from"]["sessionId"]),text(&row["subject"]),row["round"].as_u64().unwrap_or(1),
                        row["maxRounds"].as_u64().map_or("-".to_string(),|n|n.to_string()))
                }
            }
        }
        "ask"|"review-request"|"delegate"=>{
            let m=&v["message"];
            println!("{} status={} thread={}{}",text(&m["id"]),text(&m["status"]),text(&m["threadId"]),if v["deduplicated"]==true{" (dedup)"}else{""});
        }
        "next"=>println!("{}",text(&v["claim"]["taskId"])),
        "ack"=>println!("{} status={}",text(&v["question"]["id"]),text(&v["question"]["status"])),
        "join"=>println!("joined {} ({}:{})",text(&v["member"]["sessionId"]),text(&v["member"]["agent"]),text(&v["member"]["role"])),
        _=>print(v)
    }
}

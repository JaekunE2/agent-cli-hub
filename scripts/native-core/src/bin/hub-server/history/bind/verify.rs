use super::*;
use std::{io::{BufRead,BufReader,Read},path::Path};
fn time(v:&V)->Option<i64>{Some(chrono::DateTime::parse_from_rfc3339(v.as_str()?).ok()?.timestamp_millis())}
fn folder(v:&V)->Option<String>{
    let path=v.as_str()?.trim_start_matches(r"\\?\");
    Some(if cfg!(windows){path.to_lowercase()}else{path.to_owned()})
}
pub(super) fn matches(src:&Source,probe:&V)->bool{
    inspect(src,probe)==Some(true)
}
fn inspect(src:&Source,probe:&V)->Option<bool>{
    let mut input=BufReader::new(src.file()?).take(4*1024*1024);
    let mut line=vec![];
    let sent=probe["at"].as_i64()?;
    for i in 0..128{
        line.clear();
        input.read_until(b'\n',&mut line).ok()?;
        if !line.ends_with(b"\n"){return None}
        let event:V=serde_json::from_slice(&line).ok()?;
        let p=&event["payload"];
        if i==0{
            let source=format!("{} {}",p["source"],p["originator"]).to_lowercase();
            let at=time(&p["timestamp"]).or_else(||time(&event["timestamp"]))?;
            if event["type"]!="session_meta"||p["id"]!=src.id||source.contains("subagent")||
                source.contains("exec")||!p["forked_from_id"].is_null()||at<probe["spawned"].as_i64()?||
                at>sent+60000||Path::new(&folder(&p["cwd"])?)!=Path::new(&folder(&probe["cwd"])?){return None}
            continue
        }
        if probe["goal"]==true{
            if event["type"]!="event_msg"||p["type"]!="thread_goal_updated"{continue}
            let goal=&p["goal"];
            let at=time(&event["timestamp"])?;
            return Some(goal["status"]=="active"&&at>=sent-1000&&at<=sent+60000&&
                probe["hash"]==fingerprint::proof(goal["objective"].as_str()?,""))
        }
        let body=match (event["type"].as_str()?,p["type"].as_str()){
            ("event_msg",Some("user_message"))=>p["message"].as_str()?.to_owned(),
            ("response_item",Some("message")) if p["role"]=="user"=>parse::content(&p["content"]),
            ("response_item",Some("message")) if p["role"]=="assistant"=>return None,
            _=>continue
        };
        if super::super::clean::message("user",&body).is_none(){continue}
        let at=time(&event["timestamp"])?;
        return Some(at>=sent-1000&&at<=sent+60000&&probe["hash"]==fingerprint::proof(&body,""))
    }
    None
}

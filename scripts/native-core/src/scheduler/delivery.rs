use super::*;
pub fn action(b:&V)->V{
    let left=||b["left"].as_i64().unwrap_or_default();
    if !yes(&b["failed"]){
        if yes(&b["cancel"]){return json!("REPLACED")}
        if left()<=0{return json!("TIMEOUT")}
        return json!({"path":"/api/term/send","timeout":left().min(90000)})
    }
    if b["delivery"]=="not-sent"||b["status"].as_u64().is_some_and(|v|v<500)&&b["code"]!="DELIVERY_UNKNOWN"{
        return json!("fail")
    }
    if yes(&b["recorded"])||b["ok"]==true{return json!("done")}
    if !yes(&b["checked"]){return json!({"path":"/api/term/delivery","timeout":left().clamp(1,5000)})}
    if b["attempt"]==0&&b["checkCode"]=="DELIVERY_MISSING"{json!("retry")}else{json!("fail")}
}
pub fn completed(b:&V)->V{
    if b["structured"]==true{
        return match b.get("reply"){
            None=>json!({"error":"대화를 찾을 수 없습니다."}),
            Some(v) if yes(v)=>json!([v]),
            _=>json!([])
        }
    }
    let info=&b["info"];
    if info["agent"]=="codex"||b["agent"]=="codex"{
        let at=&info["turnEndedAt"];
        if !yes(at)||yes(&info["turnAborted"]){return json!([])}
        return json!([at.as_str().map(str::to_owned).unwrap_or_else(||at.to_string())])
    }
    if !matches!(text(&b["agent"]),"claude"|"agy"){return json!({"error":"대화 기록을 확인하세요."})}
    if !yes(&b["initial"])&&(yes(&b["restoring"])||yes(&info["needsInput"])||yes(&info["startupBlock"])||
        matches!(text(&info["status"]),"busy"|"waiting")){return json!([])}
    if yes(&b["reply"]){json!([b["reply"]])}else{json!([])}
}

use super::*;

fn preview(v:&V,k:&str,limit:usize,token:&str)->String {
    if v["secret"]==true || v["isSecret"]==true {return "[비공개 입력]".to_owned()}
    crate::redaction::clean(text(&v[k]),token).chars().take(limit).collect()
}

fn summary(doc:&V,live:bool,token:&str)->V {
    let mut messages=rows(&doc["messages"]).iter().rev()
        .filter(|m|matches!(text(&m["role"]),"user"|"assistant") && !text(&m["text"]).trim().is_empty())
        .take(4).map(|m|json!({"role":m["role"],"text":preview(m,"text",1100,token),
            "ts":m["ts"].as_u64().or_else(||chrono::DateTime::parse_from_rfc3339(text(&m["ts"])).ok()
                .and_then(|d|u64::try_from(d.timestamp_millis()).ok()))})).collect::<Vec<_>>();
    messages.reverse();
    let question=rows(&doc["pendingQuestions"]).first().map(|q|json!({"title":preview(q,"title",240,token)}));
    let mut out=json!({"status":disk::summary(doc,live)["status"],"messages":messages,"question":question});
    out["revision"]=json!(rows(&doc["messages"]).len());
    out["settingsRevision"]=json!(num(&doc["settingsRevision"]));
    if doc["projectReceipt"].is_string(){
        out["projectId"]=doc["projectId"].clone();
        out["taskId"]=doc["taskId"].clone();
        out["receipts"]=json!(rows(&doc["receipts"]).iter().map(|v|json!({"id":v["id"],"at":v["at"]})).collect::<Vec<_>>());
        if let Some(m)=rows(&doc["messages"]).last().filter(|m|m["role"]=="assistant"){
            let raw=preview(m,"text",usize::MAX,token);
            let n=raw.chars().count();
            out["lastOutput"]=json!(if n<=2000{raw}else{
                format!("{}\n…\n{}",raw.chars().take(997).collect::<String>(),raw.chars().skip(n-1000).collect::<String>())
            });
        }
    }
    out
}

pub(crate) fn project_activity(id:&str,token:&str)->Option<V> {
    if crate::history::policy::archived()?.contains(id){return None}
    let (doc,live)={
        let _write=settings::WRITE.lock().ok()?;
        let (_,doc)=disk::visible(id).ok()?;
        let job=runtime::active(id).ok()?;
        if let Some(job)=job.as_ref().filter(|_|doc["projectReceipt"].is_string()){
            if let Some(title)=job.project_question_title().ok()?{
                let mut activity=summary(&doc,true,token);
                activity["status"]=json!("waiting");
                activity["question"]=json!({"title":crate::redaction::clean(&title,token).chars().take(240).collect::<String>()});
                return Some(activity)
            }
        }
        (doc,job.is_some())
    };
    Some(summary(&doc,live,token))
}

#[test]
fn activity_masks_secrets() {
    let mut doc=json!({"messages":[],"pendingQuestions":[{"title":"hidden","secret":true}]});
    for i in 1..=5 {
        doc["messages"].as_array_mut().unwrap().push(json!({"role":"user","text":"opaque","ts":i,"extra":"hidden"}));
    }
    let out=summary(&doc,false,"opaque");
    assert_eq!(rows(&out["messages"]).len(),4);
    assert_eq!(out["messages"][0]["ts"],2);
    assert_eq!(out["question"]["title"],"[비공개 입력]");
    assert!(!out.to_string().contains("hidden"));
    assert!(!out.to_string().contains("opaque"));
    doc["projectReceipt"]=json!("receipt");
    doc["messages"]=json!([{"role":"assistant","text":format!("{}opaque HUB_NEEDS_INPUT","한".repeat(3000))}]);
    doc["receipts"]=json!([{"id":"fixture","hash":"hidden","at":1}]);
    let v=summary(&doc,false,"opaque");
    assert_eq!(v["receipts"],json!([{"id":"fixture","at":1}]));
    assert_eq!(v["revision"],1);
    let tail=text(&v["lastOutput"]);
    assert_eq!(tail.chars().count(),2000);
    assert!(tail.ends_with("HUB_NEEDS_INPUT")&&!tail.contains("opaque"));
    doc["messages"][0]["secret"]=json!(true);
    assert_eq!(summary(&doc,false,"opaque")["lastOutput"],"[비공개 입력]");
}

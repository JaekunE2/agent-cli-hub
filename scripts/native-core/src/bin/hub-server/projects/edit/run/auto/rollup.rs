use super::*;
pub(super) fn collect(h:&Hub,b:&V)->Result<()>{
    let _guard=sessions::WRITE.write().map_err(|_|IO)?;
    let (f,mut data)=transaction::open()?;
    let (i,j)=record::find(&data,b)?;
    let p=&mut data["projects"][i];
    let t=&p["tasks"][j];
    let graph=deps::Graph::new(p);
    let children=graph.children(t);
    if !allowed(p,t)||!graph.ready(t,true)||t["stage"]!="planned"||children.is_empty()||
        t["lastRun"].is_object()&&t["lastRun"]["endedAt"].is_null(){return Err(STALE)}
    let body=children.iter().map(|r|{
        let output=if text(&r["lastOutput"]).is_empty(){text(&r["reviewNote"])}else{text(&r["lastOutput"])};
        let excerpt=output.chars().take(400).collect::<String>();
        format!("- {} {excerpt}",text(&r["title"]))
    }).collect::<Vec<_>>().join("\n");
    let plain=t["kind"]=="review"&&rows(&t["checks"]).is_empty()&&text(&t["worktreePath"]).is_empty();
    let task=&mut p["tasks"][j];
    task["stage"]=json!(if plain{"done"}else{"review"});
    task["reviewStatus"]=json!(if plain{"approved"}else{""});
    task["reviewNote"]=json!(if plain{""}else{"하위 카드가 완료되었습니다. 결과를 검토하세요."});
    task["lastOutput"]=json!(crate::redaction::clean(&body,&h.auth.token).chars().take(2000).collect::<String>());
    append(task,if plain{"done"}else{"review-queued"},false);
    let snapshot=p.clone();
    record::save(h,f,data,i)?;
    drop(_guard);
    if plain{trigger(h.clone(),&snapshot)}
    Ok(())
}
#[test]
fn parent_does_not_start_another_cli(){
    let mut p=json!({"id":"p","autopilot":true,"maxConcurrent":1,"tasks":[
        {"id":"parent","stage":"planned","after":["child"]},
        {"id":"child","parentId":"parent","stage":"planned","writePaths":[]}]});
    assert_eq!(queue::ready(&p)[0]["taskId"],"child");
    p["tasks"][1]["stage"]=json!("done");
    let task=queue::ready(&p);
    assert_eq!(task.len(),1);
    assert_eq!(task[0]["rollup"],true);
    assert_eq!(task[0]["taskId"],"parent");
    p["tasks"][0]["reviewPaused"]=json!(true);
    assert!(queue::ready(&p).is_empty());
}

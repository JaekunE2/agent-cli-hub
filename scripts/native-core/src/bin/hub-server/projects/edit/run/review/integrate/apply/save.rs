use super::*;
pub(super) fn mark(h:&Hub,b:&V,p:&V,t:&V,v:&V,review:&V,timing:Option<V>,result:Option<V>)->Output{
    let guard=sessions::WRITE.write().map_err(|_|deny(IO))?;
    let (f,mut data)=transaction::open().map_err(deny)?;
    let (a,_)=record::find(&data,b).map_err(deny)?;
    let next=&mut data["projects"][a];
    if *next!=*p{
        return Err(conflict("Git 반영 후 보드가 변경되었습니다. 카드를 다시 열어 확인하세요."))
    }
    for task in next["tasks"].as_array_mut().ok_or_else(changed)?.iter_mut()
        .filter(|r|r["id"]==t["id"]||rows(&v["mergeTaskIds"]).contains(&r["id"])){
        if let Some(m)=task.as_object_mut(){m.remove("mergeRun");}
        if let Some(ref checked)=timing{task["testTimes"]["integrationDiff"]=checked.clone()}
        if let Some(ref tested)=result{task["testTimes"]["integrationBehavior"]=tested.clone()}
        task["testTimes"]["finalReview"]=review.clone();
        task["mergeTip"]=review["commit"].clone();
        if review["ok"]!=true{
            task["stage"]=json!("merge");
            task["reviewStatus"]=json!("merge-blocked");
            task["reviewPaused"]=json!(true);
            task["reviewNote"]=json!(format!("Git 반영 후 최종 검토 보류 · {}",text(&review["blockers"][0])));
            append(task,"merge-blocked",false);
            continue
        }
        task["stage"]=json!("done");
        task["reviewStatus"]=json!("approved");
        task["reviewPaused"]=json!(false);
        task["reviewNote"]=json!("검토한 커밋이 대상 브랜치에 반영되었습니다.");
        append(task,"done",false);
    }
    let next=next.clone();
    record::save(h,f,data,a).map_err(deny)?;
    drop(guard);
    Ok(next)
}

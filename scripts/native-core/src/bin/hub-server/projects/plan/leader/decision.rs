use super::*;
use atomic::Project;
pub(super) fn apply(h:&Hub,mut project:Project,mut t:V,b:&V)->Result<V>{
    let op=text(&b["decision"]);
    let selected=&b["selectedIds"];
    if (op=="approve-selected")!=selected.is_array()||!selected.is_null()&&!selected.is_array(){return Err(bad())}
    let rev=t["planRevision"].as_u64().unwrap_or(0);
    if op!="dispatch"&&b.get("planRevision").map_or(Some(0),V::as_u64)!=Some(rev){return Err(stale())}
    if !t["blueprint"].is_object(){
        if op=="dispatch"{
            assign::retry(&mut project.p,&mut t,b)?;
            project.save(h,Some(&t),false)?;
            if h.host.project{edit::run::auto::trigger(h.clone(),&project.p)}
        }else if !(op=="discard"&&t["state"]=="discarded"||t["state"]=="delegated"&&
            matches!(op,"approve"|"approve-selected")&&t["selectedIds"]==*selected){return Err(stale())}
        return Ok(display::result(&project,&t))
    }
    if op=="discard"{
        t.as_object_mut().ok_or_else(bad)?.remove("blueprint");
        t["state"]=json!("discarded");
        t["reply"]=json!("계획을 폐기했습니다.");
    }else{
        if !display::changes(&project.p,&project.link,&t).is_empty(){return Err(stale())}
        match op{
            "approve"|"approve-selected"=>return approve(h,&mut project,&mut t,selected),
            "edit"=>review::revise(&mut t,&b["edit"])?,
            _=>return Err(bad())
        }
    }
    project.save(h,Some(&t),false)?;
    Ok(display::result(&project,&t))
}
pub(super) fn approve(h:&Hub,project:&mut Project,t:&mut V,ids:&V)->Result<V>{
    if !h.host.project{return Err(fail(StatusCode::CONFLICT,"터미널 호스트 업데이트가 필요합니다."))}
    let tasks=review::select(t,ids)?;
    let stage=assign::append(&mut project.p,t,tasks)?;
    t.as_object_mut().ok_or_else(bad)?.remove("blueprint");
    t["state"]=json!("delegated");
    t["approvedAt"]=json!(crate::usage::millis());
    t["reply"]=json!("승인한 작업을 등록했습니다.");
    project.save(h,Some(t),false)?;
    stage.persist();
    if !rows(&t["taskIds"]).is_empty(){edit::run::auto::trigger(h.clone(),&project.p)}
    Ok(display::result(project,t))
}

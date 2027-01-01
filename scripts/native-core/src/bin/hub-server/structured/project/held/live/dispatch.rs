use super::*;
type State=Result<(&'static str,bool)>;
pub(in crate::structured::project::held) fn submit(h:&Hub,db:File,mut doc:V,b:V,free:bool)->State{
    let id=text(&doc["id"]).to_owned();
    let saved=matches!(text(&b["mode"]),"release"|"cancel");
    if !doc["pendingProjectReply"].is_null()||!rows(&doc["queue"]).is_empty()||
        !rows(&doc["pendingQuestions"]).is_empty()||!saved&&b["active"]!=true{return Err(CONFLICT)}
    let fingerprint=scope(&doc,&b);
    let req=if saved{
        view::notify(id.clone());
        let Some(req)=slot::take(&id,&b,&fingerprint)?else{return Ok(("skipped",true))};
        req
    }else{b["direct"].clone()};
    input::validation::settings(&doc,&req)?;
    let live=runtime::active(&id)?;
    if req["action"]=="answer"{
        let Some(job)=&live else{return if saved{Ok(("skipped",true))}else{Err(CONFLICT)}};
        if b["remote"]==true||!job.project_question(&req)?{return Err(CONFLICT)}
    }else{
        if delivery::seen(&doc,&req)?{return Ok(("accepted",false))}
        if live.is_some(){return Err(CONFLICT)}
        followup::validate(&doc,&req)?;
        delivery::revision(&doc,&req)?;
    }
    if !free{
        if saved||req["secret"]==true||req["isSecret"]==true||req.to_string().len()>120000||
            crate::redaction::clean(&req.to_string(),&h.auth.token)!=req.to_string(){return Err(CONFLICT)}
        if live.is_none(){delivery::prepare(&doc,&req)?;}
        let fresh=slot::hold(&id,&b,fingerprint)?;
        if let Some(job)=live{job.changed.send_modify(|n|*n+=1);}
        return Ok(("queued",fresh))
    }
    if let Some(job)=live{job.answer(&req)?}else{
        let item=delivery::prepare(&doc,&req)?;
        delivery::remember(&mut doc,&req,&item);
        delivery::start(&mut doc,item)?;
        db.save(&doc)?;
        let explicit=target::claude(&doc);
        runtime::begin(h.clone(),doc,!explicit,explicit)?;
        view::notify(id);
        crate::events::publish(&h.bus,"recent",&json!({}));
    }
    Ok(("accepted",true))
}

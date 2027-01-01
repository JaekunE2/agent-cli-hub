use super::*;
mod action;
pub(super) mod validation;

pub async fn post(h: Hub,q: Params,b: V,remote: bool) -> Result<(Code,V)> {
    if remote && b.get("agent").is_some_and(|s| s!="local") {return Err(cli::DENIED)}
    for opt in ["allowFileChanges","allowHostCommands"].into_iter().filter_map(|key|b.get(key)){
        if remote || sandboxed(&b) || !opt.is_boolean() || b["agent"]!="local" ||
            !matches!(text(&b["action"]),"create"|"configure"){return Err(cli::DENIED)}
    }
    let checked = validation::preflight(&b).await?;
    spawn_blocking(move|| {
        let _lock = settings::WRITE.lock().map_err(|_| IO)?;
        let action = text(&b["action"]);
        if action == "create" {
            let doc = config::create(&b)?;
            crate::events::publish(&h.bus,"recent",&json!({}));
            return Ok((Code::CREATED,view::make(&doc,None,&Params::new())))
        }
        let id = text(&b["id"]);
        let (db,mut doc) = disk::visible(id)?;
        cli::allow(&doc,&b,remote)?;
        if doc["projectReceipt"].is_string()&&matches!(action,"send"|"answer"){
            drop(_lock);
            return project::held::live::input(&h,&doc,b,&q,remote)
        }
        let current = runtime::active(id)?;
        let old = current.as_ref();
        if action=="answer" && !text(&b["promptId"]).starts_with("codex-question:") {
            if let Some(job)=old{
                if remote{return Err(cli::DENIED)}
                validation::settings(&doc,&b)?;
                job.answer(&b)?;
                return Ok((Code::OK,job.view(&q)?))
            }
        }
        let status = if matches!(action,"send"|"dot-send"|"queue") {Code::ACCEPTED} else {Code::OK};
        if questions::answered(&doc,&b){return Ok((status,show(old,&doc,&q)?))}
        if action=="receipt"&&b["probe"]==true {
            let receipt=delivery::lookup(&doc,&b)?;
            let mut view=show(old,&doc,&q)?;
            view["deliveryReceipt"]=receipt;
            return Ok((Code::OK,view))
        }
        if matches!(action,"send"|"dot-send"|"queue"|"receipt") && delivery::seen(&doc,&b)? {
            return Ok((status,show(old,&doc,&q)?))
        }
        if action == "stop" {
            delivery::revision(&doc,&b)?;
            if let Some(job) = old {job.stop()?}
            return Ok((status,show(old,&doc,&q)?))
        }
        project::followup::validate(&doc,&b)?;
        if action != "queue-remove" { validation::settings(&doc,&b)? }
        if let Some((server,model)) = checked {
            if doc["serverId"] != server || doc["account"] != model {return Err(CONFLICT)}
        }
        let (status,start,query) = if matches!(action,"fork"|"fork-replay") {
            let (new,replay) = config::branch(&doc,&b)?;
            doc = new;
            (Code::CREATED,replay,Params::new())
        } else {
            let start = action::apply(&mut doc,&b,old.is_some())?;
            db.save(&doc)?;
            if action=="dismiss-questions"{
                if let Some(m)=rows(&doc["messages"]).iter().rev().find(|m|m["role"]=="user"&&text(&m["origin"]).is_empty()){
                    crate::history::smart::dismiss(&h,id,text(&m["id"]));
                }
            }
            if let Some(job) = old {job.update(&doc)?}
            (status,start,q)
        };
        crate::events::publish(&h.bus,"recent",&json!({}));
        let new_id = text(&doc["id"]).to_owned();
        if start {
            let interactive=matches!(action,"send"|"answer")&&!remote&&!sandboxed(&b)&&
                notice::ordinary(&b,&json!({"role":"user"}));
            let job = runtime::begin(h,doc,remote,interactive)?;
            view::notify(new_id);
            return Ok((status,job.view(&query)?))
        }
        view::notify(new_id);
        let live = if status == Code::CREATED {None} else {old};
        Ok((status,show(live,&doc,&query)?))
    }).await.map_err(|_| IO)?
}

pub(super) fn sandboxed(request:&V)->bool{
    ["sandbox","sandboxId","sandboxProfile","sandboxMode","vmId"].iter()
        .any(|k|!request[*k].is_null() && request[*k]!=false)
}

fn show(job: Option<&Arc<runtime::Job>>,doc: &V,q: &Params) -> Result<V> {
    if let Some(job) = job {job.view(q)} else {Ok(view::make(doc,None,q))}
}

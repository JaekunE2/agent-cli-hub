use super::*;
mod check;
fn ticket(st:&V,id:&str)->Result<V>{
    let t=rows(&st["tickets"]).iter().find(|t|t["id"]==id).ok_or(UNKNOWN)?;
    Ok(crate::dashboard::home::gpu_ticket(t,false))
}
pub(super) fn handle(port:u16,op:&str,b:V)->Result<V>{
    let path=crate::remote::gpu_queue(port);
    let id=text(&b["id"]);
    let initial=load(&File::open(&path)?)?;
    if op=="ticket"{return ticket(&initial,id)}
    if !crate::instance::enabled(port,"CCD_GPU_GRANT")&&op!="plan"{return Err(READ_ONLY)}
    if op=="storage"{return transfer::storage_action(&b)}
    if matches!(op,"execute"|"follow"|"fetch"){return execute::dispatch(op,&b,&initial)}
    let cfg=&servers::config()?["gpu"];
    let spec=if op=="request"{Some(request::spec(&b)?)}else{None};
    if op=="request"&&b["localLlm"]==true&&cfg["blockLocalLlm"]==true&&
        spec.as_ref().is_some_and(|t|matches!(text(&t["gpu"]),"any"|"auto")||text(&t["gpu"]).starts_with("local:")){
        return Err((Code::CONFLICT,"로컬 LLM 실행이 비활성화되어 있습니다. 원격 GPU를 선택하세요."))
    }
    let scan=matches!(op,"plan"|"request"|"tick");
    let devices=if scan{devices::sample(cfg,&initial,spec.as_ref(),op=="plan")?}else{vec![]};
    let now=now();
    let _lock=UPDATE.lock().map_err(|_|IO)?;
    let file=File::open(path)?;
    let mut state=load(&file)?;
    if op=="plan"{
        for g in &devices{capacity::heat(&mut state,g,cfg)?}
        return schedule::preview(&state,cfg,&devices,&b,now)
    }
    let before=(op=="tick").then(||state.clone());
    let out=if let Some(t)=spec{
        check::capacity(&t,&devices,cfg)?;
        let id=request::add(&mut state,&b,t,now)?;
        schedule::run(&mut state,cfg,&devices,now)?;
        ticket(&state,&id)?
    }else if op=="tick"{
        reap::apply(&mut state,now)?;
        schedule::run(&mut state,cfg,&devices,now)?;
        V::Null
    }else{action::change(&mut state,op,&b,now)?};
    if before.as_ref()!=Some(&state){file.save(&state)?}
    if op!="tick"{observe::signal()}
    Ok(out)
}

use super::*;
fn active(h:&Hub,job:&str)->bool{
    !h.stopping.load(std::sync::atomic::Ordering::Relaxed)
        &&JOBS.lock().ok().is_some_and(|v|v.get(job).is_some_and(|(_,j)|j["cancelled"]!=true))
}
fn increment(job:&str,key:&str){
    let _=update(job,|row|row[key]=json!(row[key].as_u64().unwrap_or_default()+1));
}
pub(super) fn run(h:&Hub,b:&V,job:&str)->Result<(),String>{
    let store=Store::load(b)?;
    let sid=text(&b["sessionId"]);
    if !auto::enabled(&store,sid){return Err("먼저 자동 기억을 켜세요.".into())}
    let policy=history::policy::read().ok_or(BAD)?;
    let docs=history::catalog::list(true).ok_or(BAD)?;
    for src in docs.files.iter(){
        if !active(h,job){break}
        if (!sid.is_empty()&&src.id!=sid)||policy.hidden.contains(&src.id)||
            !matches!(src.agent,"codex"|"claude"|"agy"){continue}
        let Some(info)=history::catalog::preview(src)else{continue};
        if info.auto||store::session_path(&info.cwd).is_none_or(|cwd|store::folder(&cwd)!=store.key)||
            !auto::enabled(&store,&src.id){continue}
        increment(job,"sessions");
        let mut error=None;
        let read=turns::Stream::default().read(src,&h.auth.token,|turn|{
            if !active(h,job){return false}
            let Some(mut turn)=turn else{return true};
            turn.request=cut(&turns::summary(&turn.request,&h.auth.token),240);
            if turn.at>crate::usage::millis()+60000||turns::kind(&turn.request,&turn.answer)=="세션"{return true}
            let Some(body)=turn.pair()else{return true};
            let _guard=GATE.blocking_lock();
            let Ok(current)=Store::load(b)else{error=Some(BAD.to_owned());return false};
            if current.root!=store.root||!auto::enabled(&current,&src.id){return false}
            let input=json!({"action":"save","sessionId":src.id,"source":format!("History {}",src.agent),"text":body});
            let saved=notes::run(&current,&input,&h.auth.token,Some(turn.at));
            drop(_guard);
            match saved{
                Ok(v)=>{
                    let dup=v["duplicate"]==true;
                    increment(job,if dup{"duplicate"}else{"saved"});
                    if !dup&&v["id"].is_string()&&
                        matches!(turns::kind(&turn.request,&turn.answer),"사용자 선호"|"결정"|"문제 해결"|"작업 결과"){
                        if let Err(err)=library::jobs::collect(&h,&store.cwd,&store.key,src.agent,&body,&turn.answer){
                            eprintln!("프로젝트 위키 원문을 대기열에 등록하지 못했습니다: {err}");
                        }
                    }
                }
                Err(e)=>{error=Some(e);return false}
            }
            true
        });
        if let Some(e)=error{return Err(e)}
        read.ok_or(BAD)?;
    }
    Ok(())
}

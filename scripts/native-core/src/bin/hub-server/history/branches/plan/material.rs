use super::*;
pub(super) fn child(s:&Snapshot,q:&Input,cwd:&str,title:&str,body:&mut V)->Result<()>{
    let codex=s.src.agent=="codex";
    if codex&&!crate::history::bind::same_profile(&q.id,body["env"]["CODEX_HOME"].as_str()){
        return Err(fail("원본 Codex 계정에서 분기하세요. 다른 계정으로 대화 원본을 복사하지 않았습니다."))
    }
    if codex&&q.mode=="fork"&&s.latest&&!q.isolate{
        crate::launch::verify_lineage(&q.id)?;
        let args=body["args"].as_array_mut().ok_or_else(stale)?;
        args.extend([json!("fork"),json!(q.id)]);
        return Ok(())
    }
    if q.mode=="fork-edit"&&s.index==0{return Ok(())}
    let child=if codex{uuid()?}else{text(&body["meta"]["sessionId"]).into()};
    if !crate::history::files::valid(&child){return Err(stale())}
    let args=body["args"].as_array_mut().ok_or_else(stale)?;
    if codex{
        args.extend([json!("resume"),json!(child)]);
    }else{
        let i=args.iter().position(|v|*v=="--session-id").ok_or_else(stale)?;
        args[i]="--resume".into();
    }
    let src=copy::new_file(s,q,&child,cwd,title).ok_or_else(||
        fail("선택한 지점까지의 기록을 복사할 수 없습니다. 페이지로 나뉜 Codex 기록은 마지막 메시지에서 분기하세요."))?;
    crate::history::catalog::remember(src);
    body["meta"]["sessionId"]=child.into();
    Ok(())
}

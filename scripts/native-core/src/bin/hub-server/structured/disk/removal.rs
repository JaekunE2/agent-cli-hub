use super::*;
use crate::history::{files::{plain,Source},policy};

pub(crate) fn local_record(id:&str)->Result<Source>{
    if !valid_id(id){return Err(MISSING)}
    if runtime::active(id)?.is_some(){return Err(CONFLICT)}
    let root=std::env::current_dir().map_err(|_|IO)?.join("data");
    let path=root.join("structured-chat").join(format!("{id}.json"));
    let mtime=plain(&path).ok_or(MISSING)?.modified().map_err(|_|IO)?;
    let (_,doc)=visible(id)?;
    if doc["agent"]!="local"{return Err(MISSING)}
    let linked=policy::read().ok_or(IO)?.owners.contains_key(id);
    if linked||doc["projectReadOnly"]==true||["projectReceipt","projectId","taskId","pendingProjectReply"]
        .iter().any(|key|!doc[*key].is_null()){
        return Err((Code::CONFLICT,"프로젝트에 연결된 대화입니다. 작업 내역을 먼저 확인하세요."))
    }
    let pending=|k:&str|!doc[k].is_null()&&!doc[k].as_array().is_some_and(Vec::is_empty);
    if !matches!(text(&doc["status"]),"idle"|"done"|"failed"|"stopped")||pending("queue")||pending("pendingQuestions"){
        return Err((Code::CONFLICT,"진행 중인 작업과 대기 메시지를 먼저 확인하세요."))
    }
    Ok(Source{id:id.into(),agent:"local",path,root,mtime})
}

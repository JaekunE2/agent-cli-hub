use super::*;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD,Engine};
use sha2::{Digest,Sha256};
use crate::library::files;
mod digest;
mod evidence;
pub(in crate::projects) use evidence::{capture,record,decision};

fn changed()->Reply{
    (StatusCode::CONFLICT,Json(json!({"error":"승인 후 작업 조건이나 담당 파일이 변경됐습니다. 계획을 다시 확인하세요.",
        "code":"PLAN_CHANGED","delivery":"not-sent"})))
}
pub(in crate::projects) fn verify(data:&V,p:&V,t:&V,cwd:&str)->std::result::Result<(),Reply>{
    let id=text(&t["leaderTurnId"]);
    if id.is_empty()||t["lastRun"].is_object(){return Ok(())}
    let turns=rows(&data["links"][text(&p["id"])]["leaderTurns"]);
    let Some(turn)=turns.iter().find(|v|v["id"]==id)else{return Ok(())};
    if let Some(version)=turn.get("decisionVersion"){
        let raw=text(&p["decisions"]);
        let current=crate::schedule::storage::digest(raw.as_bytes());
        if *version!=if raw.is_empty(){""}else{&current[..10]}{return Err(changed())}
    }
    let evidence=rows(&turn["approvedFiles"]);
    let Some(saved)=evidence.iter().find(|v|v["id"]==t["id"])else{return Ok(())};
    let paths=rows(&t["writePaths"]);
    if saved["definition"]!=evidence::definition(t)||
        saved["digest"]!=digest::inspect(cwd,paths).ok_or_else(changed)?{return Err(changed())}
    Ok(())
}

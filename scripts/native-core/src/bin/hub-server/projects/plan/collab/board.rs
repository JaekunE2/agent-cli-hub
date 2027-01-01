use super::*;
use crate::projects::details::verification::contract::CasTaskBoard;
mod guard;
pub(super) use guard::handoff;

pub(super) fn enabled()->bool{crate::local_llm::settings::omh_flags().cas_overlap_guard}

// Rebuild revisions from the same durable log as the claims (including releases).
fn read(c:&Room)->CasTaskBoard{
    let mut board=CasTaskBoard::new();
    for t in rows(&c.p["tasks"]){
        let id=text(&t["id"]);
        let owner=c.b["claims"][id]["sessionId"].as_str().map(str::to_owned);
        board.insert(id,text(&t["stage"]),owner);
    }
    for event in rows(&c.b["claimHistory"]){
        if let Some(t)=board.tasks.get_mut(text(&event["taskId"])){t.revision+=1}
    }
    board
}

pub(super) fn snapshot(c:&Room,out:&mut V){
    if !enabled(){return}
    let mut data=json!(read(c));
    data["projectRevision"]=c.p["revision"].clone();
    guard::warnings(c,&mut data);
    out["taskBoard"]=data;
}

pub(super) fn check(c:&Room,id:&str,b:&V,release:bool)->Result<()>{
    if !enabled(){return Ok(())}
    let mut board=read(c);
    let revision=b["expectedRevision"].as_u64();
    let stale=||error(StatusCode::CONFLICT,"STALE_CLAIM","담당 정보가 바뀌었습니다. 새로고침 후 다시 선택하세요.");
    if b["projectRevision"]!=c.p["revision"]{return Err(stale())}
    let owner=if release{None}else{Some(text(&b["sessionId"]).to_owned())};
    let status=if release{"available"}else{"claimed"};
    board.transition(id,revision.ok_or_else(stale)?,status,owner).map_err(|_|stale())?;
    if !release&&guard::blocked(c,c.task(id)?){return Err(error(StatusCode::CONFLICT,
        "WRITE_SCOPE_CONFLICT","다른 담당 작업과 수정 경로가 겹칩니다. 파일 범위를 나눠 주세요."))}
    Ok(())
}
pub(super) fn available(c:&Room,t:&V)->bool{!enabled()||!guard::blocked(c,t)}
pub(super) fn expected(c:&Room,id:&str,b:&mut V){
    if !enabled(){return}
    b["expectedRevision"]=json!(read(c).get(id).map(|t|t.revision));
    b["projectRevision"]=c.p["revision"].clone();
}

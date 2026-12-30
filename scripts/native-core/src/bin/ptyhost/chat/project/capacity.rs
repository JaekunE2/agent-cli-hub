use super::*;
use sha2::{Digest,Sha256};
pub(super) struct Run{
    pub project:String,pub task:String,pub term:String,pub started:Option<u64>,
    pub scope:String,pub waiting:bool,
    pub(super) slots:usize,peers:Arc<Vec<(String,String)>>,
}
fn active(t:&V)->bool{
    t["nativeLaunch"].is_object()||t["stage"]=="doing"&&t["reviewPaused"]!=true&&
        t["lastRun"]["endedAt"].is_null()&&(t["autoExclude"]!=true||t["lastRun"].is_object())
}
fn waiting(t:&V)->bool{
    !t["nativeLaunch"].is_object()&&t["reviewStatus"]=="awaiting-input"&&t["lastRun"]["apiState"]!="started"
}
fn scope(p:&V,t:&V,r:&V)->String{
    let v=json!([t["title"],t["detail"],t["checks"],t["writePaths"],t.get("prerequisites").unwrap_or(&t["after"]),
        t["version"],t["worktreePath"],p["cwd"],r["runId"],r["agent"],r["account"]]);
    Sha256::digest(v.to_string().as_bytes()).iter().map(|b|format!("{b:02x}")).collect()
}
pub(super) fn record(p:&V,runs:&mut Runs)->Option<()>{
    let rows=p["tasks"].as_array()?;
    let cap=p["maxConcurrent"].as_u64().unwrap_or(2).clamp(1,6) as usize;
    let busy=rows.iter().filter(|t|active(t)&&!waiting(t)).count();
    let peers=Arc::new(rows.iter().filter(|t|active(t)&&waiting(t)).filter_map(|t|{
        let r=&t["lastRun"];
        Some((r["termId"].as_str()?.to_owned(),r["runId"].as_str()?.to_owned()))
    }).collect::<Vec<_>>());
    for t in rows.iter().filter(|t|active(t)){
        let r=if t["nativeLaunch"].is_object(){&t["nativeLaunch"]}else{&t["lastRun"]};
        if r["apiAttemptId"].is_string()&&!r["termId"].is_string(){continue}
        let Some(id)=r["runId"].as_str()else{continue};
        let item=Run{project:p["id"].as_str()?.into(),task:t["id"].as_str()?.into(),
            term:r["termId"].as_str()?.into(),started:r["startedAt"].as_u64(),
            scope:scope(p,t,r),waiting:waiting(t),slots:cap.saturating_sub(busy),peers:peers.clone()};
        if runs.insert(id.into(),Arc::new(item)).is_some(){return None}
    }
    Some(())
}
impl Run{
    pub(super) fn blocked(&self,state:&crate::state::State,t:&Term)->bool{
        if !self.waiting{return false}
        let before=priority(t);
        self.peers.iter().filter(|(id,run)|id!=&self.term&&state.terms.get(id).is_some_and(|u|
            u.exited.is_none()&&u.meta["projectTask"]["runId"]==*run&&reserved(u,before))).count()>=self.slots
    }
}
fn priority(t:&Term)->(u64,&str){
    (t.meta["queuedChat"][0]["at"].as_u64().unwrap_or(u64::MAX),&t.id)
}
fn reserved(t:&Term,before:(u64,&str))->bool{
    t.meta["needsInput"]!=true&&(t.meta["status"]=="busy"||t.meta["turnActive"]==true||
        t.write>t.meta["turnEndedAt"].as_u64().unwrap_or(0)||t.meta["queuedChat"][0]["_projectWait"]==true&&priority(t)<before)
}

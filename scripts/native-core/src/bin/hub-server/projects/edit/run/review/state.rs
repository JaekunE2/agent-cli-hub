use super::*;
fn current(p:&V)->bool{["pausedAt","archivedAt"].iter().all(|k|p[*k].as_u64().unwrap_or(0)==0)}
impl Job{
    pub(super) fn task(&self)->&V{&self.p["tasks"][self.j]}
    pub(super) fn matches(&self,p:&V,j:usize)->bool{
        let t=&p["tasks"][j];
        current(p)&&t["reviewRun"]["id"]==self.who["reviewId"]&&t["reviewStatus"]=="reviewing"&&
            t["stage"]=="review"&&t["reviewPaused"]!=true&&auto::deps::ready(p,t)&&
            writer::folder(&self.p,self.task())==writer::folder(p,t)&&
            ["agent","account","effort","model","reviewSettings","autoModel","decisions"].iter()
                .all(|k|self.p[*k]==p[*k])&&
            ["agent","account","effort","model","apiExecution","lastRun","autoExclude"].iter()
                .all(|k|self.task()[*k]==t[*k])&&
            evidence::basis(&self.p,self.task())==evidence::basis(p,t)
    }
}
pub(in crate::projects::edit::run) fn trigger(h:&Hub,p:&V){
    if !current(p)||rows(&p["tasks"]).iter().any(|t|t["reviewStatus"]=="reviewing"){return}
    if let Some(t)=rows(&p["tasks"]).iter().find(|t|claim::ready(p,t)){
        let b=json!({"projectId":p["id"],"taskId":t["id"],"async":true});
        tokio::spawn(submit(h.clone(),b));
    }
}
pub(in crate::projects::edit::run) fn interrupt(h:&Hub,who:&V)->Result<()>{
    let _guard=sessions::WRITE.write().map_err(|_|IO)?;
    let (file,mut d)=transaction::open()?;
    let (i,j)=record::find(&d,who)?;
    let t=&mut d["projects"][i]["tasks"][j];
    if t["reviewRun"]["native"]!=true||t["reviewRun"]["id"]!=who["reviewId"]||
        t["reviewStatus"]!="reviewing"{return Err(STALE)}
    t["reviewStatus"]=json!("error");
    t["reviewPaused"]=json!(true);
    t["reviewNote"]=json!("검토 결과를 저장하지 못했습니다. 중복 요청을 막기 위해 멈췄습니다. 다시 검토하세요.");
    t.as_object_mut().ok_or(IO)?.remove("reviewRun");
    append(t,"paused",false);
    record::save(h,file,d,i)
}

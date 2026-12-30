use crate::{gateway::Host,state::{State,Term},guard,requests::Reply};
use serde_json::{json,Value as V};
pub(crate) mod find;
pub(crate) mod missing;
mod project;
mod schedule;
mod isolation;
mod remote;
pub(crate) mod bind;
fn fail()->Reply{
    (409,json!({"ok":false,"code":"TERMINAL_CHANGED","delivery":"not-sent",
        "error":"기존 세션의 연결이나 작업 폴더가 바뀌었습니다. 다시 확인하세요."}))
}
fn missing()->Reply{(200,json!({"missing":true}))}
fn show(t:&Term,existing:bool)->Reply{
    if t.exited.is_some()||t.process.is_none()||t.hibernate.is_some()||!t.meta["hibernation"].is_null()||
        t.meta["operator"]==true||!remote::display_allowed(&t.meta)||!t.meta["projectTask"].is_null()||
        guard::allowed(&t.id,&t.meta).is_none(){return fail()}
    let mut output=t.display();
    output["ok"]=json!(true);
    output["existing"]=json!(existing);
    if let Some(branch)=t.meta["isolatedBranch"].as_str(){
        output["isolatedBranch"]=json!(branch)
    }
    (200,output)
}
impl Host{
    // Both the final duplicate check and insertion run under the PTY host state lock.
    pub(super) fn launch(&self,s:&mut State,mut b:V)->Reply{
        match b["op"].as_str(){
            Some("missing-source")=>return missing::proof(s,&b),
            Some("lookup")=>return find::replay(s,&b["stamp"],&b["prior"]),
            Some("find")=>return find::active(s,&b["sid"],&b["agent"],&b["account"]).unwrap_or_else(missing),
            Some("bind")=>{
                let out=bind::apply(s,&b);
                if out.0==200{self.overview.send_replace(())}
                return out
            }
            Some("smart")=>return bind::smart(s,&b),
            Some("start")=>{}
            _=>return fail()
        }
        let mut term=b["term"].take();
        if !isolation::valid(s,&mut term){return fail()}
        if !term["meta"]["remoteRun"].is_null(){return remote::start(self,s,term)}
        if let Some(task)=term.as_object_mut().and_then(|m|m.remove("scheduleStart")){
            return schedule::start(self,s,term,task)
        }
        let prompt=term["projectPrompt"].take();
        let meta=&term["meta"];
        if !meta["projectTask"].is_null()||!prompt.is_null(){
            return project::start(self,s,term,prompt)
        }
        if let Some(id)=meta["parentTermId"].as_str(){
            if !s.terms.get(id).is_some_and(|p|p.exited.is_none()&&p.started==meta["parentStartedAt"].as_u64().unwrap_or(0)
                &&p.hibernate.is_none()&&p.meta["remoteRun"].is_null()){return fail()}
        }
        if let Some(stamp)=meta["launchStamp"].as_str(){
            if let Some(t)=s.terms.values().find(|t|t.meta["launchStamp"]==stamp){return show(t,true)}
        }
        let account=meta["accountId"].as_str().unwrap_or("default");
        if let Some(result)=find::active(s,&meta["sessionId"],&meta["agent"],&json!(account)){return result}
        let Some(id)=term["id"].as_str().map(str::to_owned)else{return fail()};
        if !find::allowed(&id,meta){return fail()}
        if matches!(meta["agent"].as_str(),Some("codex"|"agy"))&&meta["sessionId"].is_null(){
            term["meta"]["pendingSmart"]=json!(false);
        }
        let (status,_)=self.handle(s,"/spawn",term.take());
        if status!=200{return (409,json!({"ok":false,"code":"LAUNCH_FAILED","delivery":"not-sent",
            "error":"터미널을 시작하지 못했습니다. 설치한 CLI와 작업 폴더를 확인하세요."}))}
        let result=show(&s.terms[&id],false);
        if result.0!=200{return (503,json!({"ok":false,"delivery":"unconfirmed"}))}
        result
    }
}

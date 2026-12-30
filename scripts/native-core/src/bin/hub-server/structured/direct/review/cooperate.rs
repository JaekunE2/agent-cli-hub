use super::*;
mod pending;
mod run;

static ACTIVE:Mutex<Vec<String>>=Mutex::new(Vec::new());
struct Lease(String);
impl Drop for Lease{
    fn drop(&mut self){
        if let Ok(mut terms)=ACTIVE.lock(){terms.retain(|k|k!=&self.0)}
    }
}
pub(crate) struct Check{binding:V,question:String,team:Vec<String>,cfg:V,note:Option<&'static str>}

pub(crate) async fn prepare(h:&Hub,b:&V)->Option<Check>{
    let mode=b["cooperate"].as_str().filter(|s|!s.is_empty())?;
    let mut check=Check{binding:json!({"termId":b["id"],"sessionId":b["expectedSessionId"],
        "expectedStartedAt":b["expectedStartedAt"]}),question:text(&b["text"]).chars().take(5000).collect(),
        team:vec![],cfg:V::Null,note:Some("기존 세션과 협업 설정을 확인하세요.")};
    let Ok(bound)=binding::current(h,&check.binding).await else{return Some(check)};
    let Ok(Ok(cfg))=spawn_blocking(crate::dashboard::home::delegation::review_config).await else{return Some(check)};
    check.team=choose(mode,&bound["agent"],&cfg);
    check.note=check.team.is_empty().then_some("설정에서 다른 AI를 허용하세요. 병렬은 두 명이 필요합니다.");
    check.cfg=cfg;
    check.binding=bound;
    Some(check)
}

fn choose(mode:&str,main:&V,cfg:&V)->Vec<String>{
    if cfg["mode"]=="off"{return vec![]}
    let n=if mode=="parallel"{2}else{1};
    let choices:Vec<_>=rows(&cfg["allowedAgents"]).iter().filter(|a|*a!=main)
        .map(text).filter(|a|matches!(*a,"codex"|"claude"|"agy")&&
            (matches!(mode,"parallel"|"auto")||mode==*a)).take(n).map(str::to_owned).collect();
    if choices.len()==n{choices}else{vec![]}
}

impl Check{
    pub(crate) fn start(self,h:Hub,v:&mut V){
        if v["ok"]!=true{return}
        if let Some(note)=self.note{v["coopNote"]=json!(note);return}
        let key=binding::id(&self.binding["termId"]);
        let Ok(mut terms)=ACTIVE.lock()else{return};
        if terms.len()>=16 || terms.contains(&key){
            v["coopNote"]=json!("이전 협업이 진행 중입니다.");
            return
        }
        terms.push(key.clone());
        let lease=Lease(key);
        let queue=if v["queued"]==true{Some(v["queueId"].clone())}else{None};
        tokio::spawn(async move{
            let _lease=lease;
            if let Some(id)=queue{
                if !pending::confirmed(&h,&self.binding,&id).await{return}
            }
            let Ok(b)=binding::current(&h,&self.binding).await else{return};
            if self.binding!=b{return}
            let Some(_guard)=crate::lifecycle::reserve_sidechat(&b)else{return};
            run::start(h,b,self.question,self.team,self.cfg).await;
        });
    }
}

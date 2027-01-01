use super::*;

#[derive(Clone,Eq,PartialEq,Hash)]
pub(super) struct Target{
    pub id:String,pub pid:u64,pub started:u64,pub session:String,pub agent:String,
}
impl Target{
    pub(super) fn from_row(t:&V)->Option<Self>{
        if t["operator"]!=false||!t["remoteRun"].is_null()||!t["exited"].is_null()||
            t["hibernation"]==true||t["restoring"]==true||t["modelObserved"]==true||
            t["effortObserved"]==true{return None}
        let agent=t["agent"].as_str()?;
        let session=t["sessionId"].as_str()?;
        let id=t["id"].as_str()?;
        let pid=t["pid"].as_u64()?;
        let started=t["startedAt"].as_u64()?;
        if !matches!(agent,"codex"|"claude"|"agy")||!crate::history::files::valid(session)||
            pid==0||started==0||id.is_empty()||id.len()>64{return None}
        Some(Self{id:id.into(),pid,started,session:session.into(),agent:agent.into()})
    }
}

#[derive(Default)]
pub(super) struct Sample{
    stamp:Option<(u64,u64)>,next:Option<Instant>,current:V,
}
impl Sample{
    pub(super) fn due(&mut self,row:&V,now:Instant)->bool{
        let output=row["lastOutputAt"].as_u64().unwrap_or_default();
        let stamp=(output,row["lastResizeAt"].as_u64().unwrap_or_default());
        if output==0||self.stamp==Some(stamp)||self.next.is_some_and(|at|now<at){return false}
        self.stamp=Some(stamp);
        self.next=Some(now+Duration::from_secs(3));
        true
    }
    pub(super) fn record(&mut self,result:Option<V>){
        let Some(v)=result else{
            self.stamp=None;
            self.next=Some(Instant::now()+Duration::from_secs(15));
            self.current=V::Null;
            return
        };
        if v["model"].is_string()&&v["model"]!=self.current["model"]{
            let changed=self.current["model"].is_string()||self.current["effort"].is_string();
            self.current=v;
            if changed&&self.current["effort"].is_null(){self.current["effort"]=json!("")}
        }else if v["effort"].is_string(){
            self.current["effort"]=v["effort"].clone();
        }
    }
    pub(super) fn apply(&self,row:&mut V){
        if self.current["model"].is_string(){
            if self.current["model"]!=row["model"]{row["effort"]=json!("")}
            row["model"]=self.current["model"].clone();
            row["modelObserved"]=json!(true);
        }
        if self.current["effort"].is_string(){
            row["effort"]=self.current["effort"].clone();
            row["effortObserved"]=json!(true);
        }
    }
}

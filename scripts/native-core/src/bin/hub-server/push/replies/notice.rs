use super::*;

#[derive(Clone,PartialEq)]
pub(super) struct Turn{pub id:String,pub sid:String,pub start:u64,input:u64,end:u64}
impl Turn{
    pub(super) fn ready(t:&V)->Option<Self>{
        if t["appReady"]!=true||t["status"]!="idle"||!t["exited"].is_null()||
           !t["responseKind"].is_null()||!text(&t["startupBlock"]).is_empty()||
           ["needsInput","turnActive","turnAborted","startupHandling","operator","remoteRun",
            "restoring","research","projectMerge","appSession","dispatchPending","hibernation"]
            .iter().any(|k|t[k]==true)||!t["projectTask"].is_null()||t["queuedChatCount"]!=0||
            matches!(text(&t["observedTurn"]),"busy"|"stopped"|"failed"){return None}
        let id=t["id"].as_str().map(str::to_owned).or_else(||t["id"].as_u64().map(|i|i.to_string()))?;
        let sid=text(&t["sessionId"]);
        let (start,input,end)=(t["startedAt"].as_u64()?,t["lastInputAt"].as_u64()?,t["turnEndedAt"].as_u64()?);
        if sid.is_empty()||sid.len()>256||end<=start.max(input)||t["turnStoppedAt"].as_u64()>=Some(end){return None}
        Some(Self{id,sid:sid.into(),start,input,end})
    }
}
pub(super) struct Ticket{pub turn:Turn,pub id:String,pub until:u64}
impl Grants{
    pub(in crate::push) fn notices(&mut self,event:&V,terms:&[V],now:u64)->HashMap<String,(String,u64)>{
        self.0.retain(|_,g|g.until>now);
        let mut out=HashMap::new();
        if self.0.is_empty(){return out}
        let Some(target)=text(&event["target"]).strip_prefix("term:")else{return out};
        let turn=terms.iter().filter_map(Turn::ready).find(|v|v.id==target&&event["status"]=="done");
        let Ok(id)=crate::auth::random()else{return out};
        for (endpoint,g) in &mut self.0{
            g.pending.retain(|n|n.until>now&&n.turn.id!=target);
            if let Some(v)=&turn{
                let until=g.until.min(now.saturating_add(300000));
                if g.pending.len()>=32{g.pending.remove(0);}
                g.pending.push(Ticket{turn:v.clone(),id:id.clone(),until});
                out.insert(endpoint.clone(),(id.clone(),until));
            }
        }
        out
    }
}

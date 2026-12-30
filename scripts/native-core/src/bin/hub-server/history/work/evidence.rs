use super::*;
impl Log{
    pub(in crate::history) fn update(&mut self,goal:&mut crate::history::goal::Goal){
        let Some(turn)=self.current.as_mut()else{return};
        if !std::mem::take(&mut turn.dirty){return}
        let testing=turn.calls.iter().filter(|(_,a)|matches!(a,Action::Check(_))).count();
        let mut checks=Vec::new();
        let mut unresolved=turn.overflow;
        for (i,c) in turn.checks.iter().enumerate(){
            let key=|v:&V|v["checkKey"].as_str().or_else(||v["command"].as_str()).map(str::to_owned);
            if c["failed"]==true&&!turn.checks[i+1..].iter().any(|later|key(c)==key(later)){unresolved=true}
            checks.push(summary(c));
        }
        let mut activity=json!({"testing":testing,"checks":checks});
        if !turn.plan.is_null(){activity["plan"]=turn.plan.clone()}
        if turn.more_checks{activity["moreChecks"]=json!(true)}
        goal.activity(&turn.id,activity,unresolved||testing>0);
    }
}
pub(in crate::history) fn summary(c:&V)->V{
    let mut clean=json!({});
    for k in ["count","failedCount","passedCount","durationMs","waitMs","runMs"]{
        if let Some(n)=c[k].as_u64(){clean[k]=json!(n)}
    }
    if let Some(b)=c["failed"].as_bool(){clean["failed"]=json!(b)}
    clean
}


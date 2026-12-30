use super::*;
#[cfg(test)]mod tests;
impl Goal{
    // Only derive an end on the live generation. Never persist a timeout as CLI proof.
    pub(in crate::history) fn live_view(&self,id:&str,t:&V,now:i64)->Option<V>{
        let row=self.view(id)?;
        let sub=&t["smartSubmission"];
        let start=row["startedAt"].as_i64()?;
        if row["channel"]!="terminal"||row["status"]!="running"||row["agent"]!=t["agent"]||
            t["status"]!="idle"||t["exited"].is_number()||sub["id"]!=row["requestId"]||
            t["startedAt"].as_i64().is_none_or(|n|n>start)||t["needsInput"]==true||t["turnActive"]==true||
            t["restoring"]==true||t["turnAborted"]==true||t["startupHandling"]==true||
            t["startupBlock"].as_str().is_some_and(|s|!s.is_empty())||
            t["responseKind"].as_str().is_some_and(|s|!s.is_empty()){return Some(row)}
        let last=t["lastOutputAt"].as_i64().unwrap_or(0);
        let write=sub["at"].as_i64().unwrap_or(start);
        if last<start.max(write)||t["lastInputAt"].as_i64().is_some_and(|n|n>write){return Some(row)}
        let end=t["turnEndedAt"].as_i64().filter(|n|*n>=start.max(write));
        let (stamp,plain,delay)=if row["agent"]=="agy"{
            if let Some(at)=self.agy_reply{(at,true,3000)}
            else if self.agy_report.is_some()&&sub["attempts"]==3{(self.changed,false,10000)}
            else{return Some(row)}
        }else if let Some(at)=end{(at,false,6000)}else{return Some(row)};
        let at=last.max(stamp);
        if stamp<write||now.saturating_sub(at)<delay{return Some(row)}
        let mut tagged=self.tagged.clone();
        let mut finished=row;
        tagged.finish_known(at,plain||tagged.has_candidate());
        for key in ["endedAt","status","percent","reason","history","message"]{
            finished[key]=tagged.row[key].take()
        }
        if let Some(o)=finished.as_object_mut(){o.remove("confirming");}
        finished["changedAt"]=json!(at);
        Some(finished)
    }
}

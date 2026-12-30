use super::*;

#[derive(Default)]
pub(super) struct Health{
    last:Option<bool>,offline:Option<String>,previous_error:bool,
}
pub(super) struct Change{pub occurrence:String,pub error:Option<&'static str>}
impl Health{
    pub(super) fn change(&mut self,s:&V,run:&V,now:u64)->Option<Change>{
        let id=text(&run["runId"]);
        let stopped=run["status"]=="ok"&&run["actionId"]=="stop";
        let offline=s.is_null()||s["offline"]==true;
        let at=s["connection"]["at"].as_u64().unwrap_or_default();
        let err=&s["connection"]["error"];
        let pending=rows(&s["threads"]).iter().any(|t|t["state"]=="paused_delivery");
        let error=!offline&&s["paused"]!=true&&at!=0&&(!text(err).is_empty()||err==true);
        let transient=error&&!self.previous_error;
        self.previous_error=error;
        let prior=self.offline.take();
        let reason=if stopped{
            None
        }else if s["paused"]==true{return None}
        else if offline{
            if run["actionId"]!="start"||run["status"]!="ok"||id.is_empty(){return None}
            self.offline=Some(id.to_owned());
            if prior.as_deref()!=Some(id){return None}
            Some("RELAY_OFFLINE")
        }else if pending{Some("APP_FAILED")}
        else if at==0{return None}
        else if now.saturating_sub(at)>90_000{Some("TIMEOUT")}
        else if transient{return None}
        else if error{Some("APP_FAILED")}
        else{None};
        let failed=reason.is_some();
        if self.last==Some(failed){return None}
        self.last=Some(failed);
        let occurrence=if offline||stopped{id.to_owned()}else if at==0{now.to_string()}else{at.to_string()};
        Some(Change{occurrence,error:reason})
    }
}
#[cfg(test)]mod tests;

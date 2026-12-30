use super::*;

pub(super) fn initial(app:&V,b:&V,id:&str,dir:&Path,output:&Path)->V{
    json!({
        "jobId":id,"appId":app["id"],"appName":app["name"],
        "status":"running","stage":"scan","stageLabel":"내보내기 준비 중…","percent":5,
        "filesDone":0,"filesTotal":0,"skippedLarge":0,"bytes":0,
        "fileName":output.file_name().and_then(|n|n.to_str()),"outputDir":dir,"outputPath":output,
        "browserOnly":b["browserOnly"]==true,"includeOutputs":b["includeOutputs"]==true,
        "startedAt":chrono::Utc::now().timestamp_millis(),"finishedAt":null,"error":null
    })
}

impl Job{
    pub(in crate::store::export) fn dir(&self)->&Path{&self.0.dir}
    pub(super) fn expired(&self)->bool{
        self.0.finished.get().is_some_and(|t|t.elapsed()>=TTL)
    }
    pub(in crate::store::export) fn view(&self)->V{
        self.0.view.lock().unwrap_or_else(|e|e.into_inner()).clone()
    }
    pub(in crate::store::export) fn update(&self,patch:V){
        let mut view=self.0.view.lock().unwrap_or_else(|e|e.into_inner());
        if view["status"]!="running"{return}
        for k in ["stage","stageLabel","filesDone","filesTotal","skippedLarge"]{
            if let Some(v)=patch.get(k){view[k]=v.clone()}
        }
        if let Some(n)=patch["percent"].as_u64(){
            view["percent"]=json!(view["percent"].as_u64().unwrap_or(5).max(n.min(99)));
        }
    }
    pub(super) fn expire_later(&self){
        let now=Instant::now();
        let _=self.0.finished.set(now);
        if let Ok(handle)=tokio::runtime::Handle::try_current(){
            handle.spawn(async move{
                tokio::time::sleep(TTL).await;
                if let Ok(mut jobs)=JOBS.lock(){jobs.retain(|j|!j.expired())}
            });
        }
    }
}

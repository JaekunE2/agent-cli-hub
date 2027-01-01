use super::*;

impl Pty{
    pub(crate) async fn confirm_model(&self,key:&str,row:&V,cmd:&str)->Option<(V,bool)>{
        let target=Target::from_row(row)?;
        let body=screen::capture(&self.client,self.port,key,&target).await?;
        let seen=screen::extract(&body,&target)?;
        let pending=body["inputLines"].as_array()?.iter().rev().filter_map(V::as_str)
            .find_map(|s|s.trim().strip_prefix("› "))==Some(cmd);
        if seen["model"].is_string(){
            if let Some(cache)=&self.models.0{
                let mut batch=cache.lock().ok()?;
                let sample=batch.samples.entry(target).or_default();
                sample.record(Some(seen.clone()));
            }
        }
        Some((seen,pending))
    }
}

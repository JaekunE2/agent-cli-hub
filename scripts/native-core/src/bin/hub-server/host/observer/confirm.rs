use super::*;

impl Pty{
    pub(crate) async fn confirm_model(&self,key:&str,row:&V)->Option<V>{
        let target=Target::from_row(row)?;
        let seen=screen::read(&self.client,self.port,key,&target).await?;
        if seen["model"].is_string(){
            if let Some(cache)=&self.models.0{
                let mut batch=cache.lock().ok()?;
                let sample=batch.samples.entry(target).or_default();
                sample.record(Some(seen.clone()));
            }
        }
        Some(seen)
    }
}

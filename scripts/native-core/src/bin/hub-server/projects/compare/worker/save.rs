use super::*;
impl Work{
    fn locked(&self,f:impl FnOnce(&mut V)->Checked<()>)->Checked<()>{
        let _lock=self.write.lock().map_err(|_|unavailable())?;
        let (file,mut run)=record::load(&self.scope,false)?;
        if run["id"]!=self.run["id"]||run["state"]!="running"||!self.scope.matches(&run){return Err(stale())}
        f(&mut run)?;
        file.save(&run).map_err(|_|stale())
    }
    pub(super) fn finish(&self)->Checked<()>{
        self.locked(|run|{
            if rows(&run["candidates"]).iter().any(|r|!matches!(s(&r["state"]),"done"|"failed")){return Err(stale())}
            run["state"]=json!("done");
            Ok(())
        })
    }
    pub(super) fn append(&self,mut job:Job)->Checked<Job>{
        self.locked(|run|{
            let items=run["candidates"].as_array_mut().ok_or_else(stale)?;
            job.index=items.len();
            items.push(job.stub()?);
            Ok(())
        })?;
        Ok(job)
    }
    pub(super) fn get(&self,job:&Job)->Checked<V>{
        let _lock=self.write.lock().map_err(|_|unavailable())?;
        let (_,v)=record::load(&self.scope,false)?;
        let row=&v["candidates"][job.index];
        if v["id"]!=self.run["id"]||row["id"]!=job.id{return Err(stale())}
        Ok(row.clone())
    }
    pub(super) fn put(&self,i:usize,row:&V)->Checked<()>{
        self.locked(|v|{
            let curr=&mut v["candidates"][i];
            if curr["id"]!=row["id"]{return Err(stale())}
            *curr=row.clone();
            Ok(())
        })
    }
}

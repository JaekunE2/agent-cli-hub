use super::*;
use std::sync::{LazyLock,Mutex};
static LIVE:LazyLock<Mutex<HashMap<String,(usize,bool)>>>=LazyLock::new(Default::default);

/// A shared checkout cannot attribute overlapping edits to either reply.
pub(crate) struct Capture{cwd:String,repo:String,first:V}
pub(crate) fn begin(cwd:&str)->Option<Capture>{
    let (dir,base)=location(cwd)?;
    let repo=identity(&base);
    {
        let mut live=LIVE.lock().ok()?;
        let (count,bad)=live.entry(repo.clone()).or_default();
        *count+=1;
        *bad|=*count>1;
    }
    let mut job=Capture{cwd:dir,repo,first:V::Null};
    if !job.valid(){return Some(job)}
    job.first=take(&job.cwd,&base)?;
    Some(job)
}
impl Capture{
    fn valid(&self)->bool{
        LIVE.lock().is_ok_and(|map|map.get(&self.repo)==Some(&(1,false)))
    }
    pub(crate) fn finish(self)->Option<(V,V)>{
        if !self.valid()||self.first.is_null(){return None}
        let second=snapshot(&self.cwd)?;
        if !self.valid()||self.first["repo"]!=second["repo"]||self.first["branch"]!=second["branch"]{return None}
        Some((self.first.clone(),second))
    }
}
impl Drop for Capture{
    fn drop(&mut self){
        if let Ok(mut live)=LIVE.lock(){
            if let Some((n,_))=live.get_mut(&self.repo){
                *n-=1;
                if *n==0{live.remove(&self.repo);}
            }
        }
    }
}

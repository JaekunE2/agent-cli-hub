use super::*;
use crate::sessions::{disk::File,WRITE};
#[derive(Clone,Copy,PartialEq)]
pub(super) enum Kind{Project,Session,Review}
impl Kind{
    fn open(self)->Fetch<(File,Vec<V>)>{
        let path=match self{
            Self::Session=>"data/session-ci-watch.json",
            Self::Project=>"data/project-ci-watch.json",
            Self::Review=>"data/review-watch.json"
        };
        let file=File::open(path).map_err(|_|BAD)?;
        let v=file.read().map_err(|_|BAD)?.unwrap_or_else(||json!([]));
        let V::Array(rows)=v else{return Err(BAD)};
        if !rows.iter().all(V::is_object){return Err(BAD)}
        Ok((file,rows))
    }
    fn same(self,a:&V,b:&V)->bool{
        if self==Self::Project{a["id"]==b["id"]&&a["taskId"]==b["taskId"]}else{a["key"]==b["key"]}
    }
    pub(super) async fn all(self)->Fetch<Vec<V>>{
        spawn_blocking(move||self.open().map(|v|v.1)).await.map_err(|_|BAD)?
    }
    pub(super) async fn get(self,key:&V)->Fetch<V>{
        let mut matches=self.all().await?.into_iter().filter(|r|self.same(r,key));
        let old=matches.next().unwrap_or(V::Null);
        if matches.next().is_some(){return Err(CHANGED)}
        Ok(old)
    }
    pub(super) async fn save(self,old:&V,next:&V)->Fetch<()>{
        let (prev,new)=(old.clone(),next.clone());
        spawn_blocking(move||{
            let _guard=WRITE.write().map_err(|_|BAD)?;
            let (file,mut list)=self.open()?;
            let key=if new.is_null(){&prev}else{&new};
            let mut found=list.iter().filter(|row|self.same(row,key));
            if found.next().unwrap_or(&V::Null)!=&prev||found.next().is_some(){return Err(CHANGED)}
            list.retain(|r|!self.same(r,key));
            if !new.is_null(){list.insert(0,new)}
            if self==Self::Session&&list.len()>50{
                let i=list.iter().rposition(|r|r["state"]!="watching"&&r["state"]!="claimed").ok_or(CHANGED)?;
                if i==0{return Err(CHANGED)}
                list.remove(i);
            }
            file.save(&V::Array(list)).map_err(|_|BAD)
        }).await.map_err(|_|BAD)?
    }
}


use super::*;
use std::time::SystemTime;
type Stamp=(u64,SystemTime,Option<SystemTime>);
fn stamp(path:&Path)->Result<Stamp>{
    let m=files::plain(path).filter(|m|m.is_file()).ok_or(BUSY)?;
    crate::archive::file::checked(path,m.len()).ok_or(BUSY)?;
    Ok((m.len(),m.modified().map_err(|_|IO)?,m.created().ok()))
}
pub(super) struct Set(Vec<(PathBuf,PathBuf,Stamp)>);
impl Set{
    pub fn new(src:&Source)->Result<Self>{
        let mut paths=vec![src.path.clone()];
        if src.agent=="agy"{
            let id=&src.id;
            let log=src.path.parent().ok_or(IO)?;
            let base=log.ancestors().nth(4).ok_or(IO)?;
            for name in ["transcript.jsonl","transcript_full.jsonl"]{paths.push(log.join(name))}
            for ext in ["db","db-wal","db-shm","pb"]{
                paths.push(base.join("conversations").join(format!("{id}.{ext}")));
            }
            paths.push(base.join("chapter_titles").join(format!("{id}.pb")));
            paths.push(base.join("annotations").join(format!("{id}.pbtxt")));
        }
        let mut items=vec![];
        paths.sort();
        paths.dedup();
        for from in paths{
            if !from.try_exists().map_err(|_|IO)?{continue}
            let parent=from.parent().ok_or(IO)?;
            if !crate::library::files::directory(parent).unwrap_or(false){return Err(BUSY)}
            let to=parent.join(format!(".hub-remove-{}",crate::auth::random().map_err(|_|IO)?));
            let state=stamp(&from)?;
            if from==src.path&&state.1!=src.mtime{return Err(BUSY)}
            items.push((from,to,state))
        }
        if !items.iter().any(|(p,_,_)|p==&src.path){return Err(BUSY)}
        Ok(Self(items))
    }
    pub fn stage(&self)->Result<Rollback>{
        let mut r=Rollback(vec![]);
        for (from,to,expected) in &self.0{
            if stamp(from)?!=*expected||to.try_exists().map_err(|_|IO)?{return Err(BUSY)}
            fs::rename(from,to).map_err(|_|BUSY)?;
            r.0.push((from.clone(),to.clone()));
            if stamp(to)?!=*expected{return Err(BUSY)}
        }
        Ok(r)
    }
}
pub(super) struct Rollback(Vec<(PathBuf,PathBuf)>);
impl Drop for Rollback{
    fn drop(&mut self){
        for (from,to) in self.0.iter().rev(){
            if let Ok(false)=from.try_exists(){let _=fs::rename(to,from);}
        }
    }
}
impl Rollback{
    pub fn commit(mut self)->bool{self.0.drain(..).map(|(_,p)|fs::remove_file(p)).filter(|r|r.is_err()).count()==0}
}

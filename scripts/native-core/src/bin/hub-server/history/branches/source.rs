use super::*;
use super::super::{index,catalog,policy,reader::Reader};
mod context;
pub(super) struct Snapshot{
    pub src:Source,pub pos:u64,pub end:u64,pub size:u64,pub index:usize,pub latest:bool,
    pub cwd:String,pub title:String,pub anchor:String,pub role:String,pub context:String
}
impl Snapshot{
    pub fn unchanged(&self)->bool{
        self.src.file().and_then(|f|f.metadata().ok()).is_some_and(|m|m.modified().ok()==Some(self.src.mtime)&&m.len()==self.size)
    }
    pub fn get(q:&Input)->Result<Self>{
        let rules=policy::read().ok_or_else(stale)?;
        if rules.hidden.contains(&q.id){return Err(stale())}
        let src=catalog::current(&q.id).ok_or_else(stale)?;
        let shared=index::get(&src).ok_or_else(stale)?;
        let mut idx=shared.lock().map_err(|_|stale())?;
        let (mut r,time,_)=idx.refresh(&src).ok_or_else(stale)?;
        let last=idx.positions.len().checked_sub(1).ok_or_else(stale)?;
        let i=q.at.unwrap_or(last);
        let pos=*idx.positions.get(i).ok_or_else(stale)?;
        if time!=src.mtime||q.size.is_some_and(|n|n!=r.len()){return Err(stale())}
        let msg=r.message(pos).ok_or_else(stale)?;
        let end=r.pos();
        let mut cwd=idx.info.cwd.clone();
        if src.agent=="agy"{
            let mut info=super::super::parse::Info::default();
            super::super::agy::enrich(&src,&mut info);
            if !info.cwd.is_empty(){cwd=info.cwd}
        }
        let title=rules.title(&q.id,&idx.info);
        let context=if q.mode=="recover"||!q.edit_source()&&q.target.as_deref().unwrap_or(src.agent)!=src.agent||src.agent=="agy"{
            context::read(&idx.positions,&mut r,i,q,&rules)?
        }else{String::new()};
        Ok(Self{src,pos,end,index:i,latest:i==last,size:r.len(),cwd,title,context,
            anchor:clean(text(&msg["text"]),100),role:text(&msg["role"]).into()})
    }
}

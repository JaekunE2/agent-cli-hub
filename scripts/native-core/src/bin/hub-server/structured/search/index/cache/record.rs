use super::*;
#[derive(serde::Serialize,serde::Deserialize)]
pub(super) struct Record{
    cwd:String,title:String,first:String,auto:bool,rows:VecDeque<Item>,
}
impl Record{
    pub(super) fn from(d:&Doc)->Self{
        Self{cwd:d.info.cwd.clone(),title:d.info.title.clone(),first:d.info.first.clone(),
            auto:d.info.auto,rows:d.items.clone()}
    }
    pub(super) fn apply(self,d:&mut Doc,end:u64)->bool{
        if self.rows.is_empty()||self.rows.iter().enumerate().any(|(i,r)|i!=r.i){return false}
        let bytes=self.rows.iter().map(|r|r.body.len()+64).sum();
        if bytes>1024*1024{return false}
        d.bytes=bytes;
        d.info.cwd=self.cwd;
        d.info.title=self.title;
        d.info.first=self.first;
        d.info.auto=self.auto;
        d.count=self.rows.len();
        d.items=self.rows;
        d.offset=end;
        d.complete=true;
        d.restored=true;
        true
    }
    pub(super) fn write(&self,src:&Source,stamp:Stamp,bind:&str)->Option<()>{
        let mut out=flate2::write::GzEncoder::new(Vec::new(),flate2::Compression::new(2));
        serde_json::to_writer(&mut out,self).ok()?;
        let packed=out.finish().ok()?;
        if packed.len()>LIMIT{return None}
        let encrypted=protect(&packed,bind,true)?;
        if encrypted.len()+MAGIC.len()>LIMIT{return None}
        if load::stamp(src)?!=stamp||policy::read()?.hidden.contains(&src.id)||policy::archived()?.contains(&src.id){return None}
        let dest=slot(src)?;
        let folder=dest.parent()?;
        if disk::ensure(folder).is_err()&&!disk::directory(folder).ok()?{return None}
        let bytes=[MAGIC,encrypted.as_slice()].concat();
        match disk::read(&dest,LIMIT).ok()?{
            Some(prev) if prev.starts_with(MAGIC)=>disk::edit(&dest,&bytes,&prev).ok(),
            None=>disk::create(&dest,&bytes).ok(),
            _=>None
        }
    }
}

use super::*;
use std::{fs,path::PathBuf};

pub(super) struct Store{
    file:sessions::disk::File,db:PathBuf,marker:PathBuf,prior:Option<String>,
    pub rows:Vec<V>,pub seq:u64,pub migrate:bool
}
impl Store{
    pub fn open(suffix:&str)->Option<Self>{
        let name=format!("data/terms-sleep{suffix}");
        let db=PathBuf::from(format!("{name}.sqlite3"));
        let marker=PathBuf::from(format!("{name}.sqlite3.initialized"));
        let file=sessions::disk::File::open(format!("{name}.json")).ok()?;
        let marked=crate::settings::check(&marker,false).ok()?;
        for tail in ["","-wal","-shm","-journal"]{
            sessions::disk::File::open(format!("{name}.sqlite3{tail}")).ok()?;
        }
        let prior=sql::read_checkpoint(&db).ok()?;
        if prior.is_none()&&(marked||db.try_exists().ok()?){return None}
        let raw=match &prior{
            Some(s)=>Some(serde_json::from_str::<V>(s).ok()?),
            None=>file.read().ok()?
        };
        let (seq,rows)=if let Some(v)=&raw{
            if v["schemaVersion"]!=1{return None}
            let list=v["terms"].as_array()?;
            if !list.iter().all(record::valid){return None}
            (v["termSeq"].as_u64().unwrap_or(0),list.clone())
        }else{legacy::rows(suffix)?};
        let migrate=prior.is_none()&&(raw.is_some()||!rows.is_empty()||seq>0);
        Some(Self{file,db,marker,prior,rows,seq,migrate})
    }
    pub fn save(&self)->Option<()>{
        let seq=self.rows.iter().filter_map(|t|text(&t["id"]).parse::<u64>().ok()).max().unwrap_or(0).max(self.seq);
        let data=json!({"schemaVersion":1,"terms":self.rows,"termSeq":seq,
            "savedAt":chrono::Utc::now().to_rfc3339()});
        let body=data.to_string();
        if body.len()>16*1024*1024{return None}
        fs::create_dir_all("data").ok()?;
        // Never overwrite a separate writer's mirror or repair unreadable JSON silently.
        let mirror=match &self.prior{
            None=>true,
            Some(prior)=>match self.file.read(){
                Ok(Some(value))=>value.to_string()==*prior,
                Ok(None)=>true,
                Err(_)=>false
            }
        };
        sql::save_checkpoint(&self.db,&body,Some(self.prior.as_deref().unwrap_or(""))).ok()?;
        if !self.marker.try_exists().ok()?{
            fs::File::create_new(&self.marker).ok()?;
        }
        if !mirror||self.file.save(&data).is_err(){
            eprintln!("Terminal SQLite checkpoint committed. JSON mirror unchanged.");
        }
        Some(())
    }
}

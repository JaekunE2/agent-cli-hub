use super::*;
use std::{fs,io::Write,path::PathBuf};
mod location;
pub(super) struct Index<'a>{pub dir:&'a str,file:PathBuf,lock:PathBuf,remove:bool}
impl<'a> Index<'a>{
    pub(super) fn reserve(dir:&'a str)->Result<Self>{
        let file=location::index(dir)?;
        let lock=file.with_extension("lock");
        Self::init(dir,file,lock)
    }
    pub(super) fn scratch(dir:&'a str)->Result<Self>{
        let file=location::index(dir)?;
        let id=crate::schedule_write::new_uuid().map_err(|_|FAILED)?;
        let lock=file.with_extension(format!("backup-{id}"));
        Self::init(dir,file,lock)
    }
    fn init(dir:&'a str,file:PathBuf,lock:PathBuf)->Result<Self>{
        let mut handle=fs::OpenOptions::new().write(true).create_new(true).open(&lock).map_err(|_|BUSY)?;
        let index=Self{dir,file,lock,remove:true};
        let mtime=fs::symlink_metadata(&index.file).ok().and_then(|m|m.modified().ok());
        let original=files::read(&index.file,128<<20).map_err(|_|DENIED)?;
        if let Some(data)=original{
            handle.write_all(&data).map_err(|_|FAILED)?;
            handle.sync_all().map_err(|_|FAILED)?;
            if let Some(t)=mtime{let _=handle.set_modified(t);}
            drop(handle);
        }else{
            drop(handle);
            index.run(&["read-tree","--empty"])?;
        }
        Ok(index)
    }
    pub(super) fn run(&self,args:&[&str])->Result<String>{indexed(self.dir,args,0,Some(&self.lock))}
    pub(super) fn commit(&mut self,msg:&str)->Result<String>{
        let version=||git(self.dir,&["rev-parse","--quiet","--verify","HEAD"]).ok();
        let old=version();
        let r=self.run(&["commit","-m",msg]);
        if r.is_err()&&version()==old{
            return Err((StatusCode::UNPROCESSABLE_ENTITY,"커밋할 변경, Git 사용자 설정과 커밋 훅을 확인하세요."))
        }
        self.remove=false;
        if r.is_err(){return Err(APPLIED)}
        let id=version().ok_or(APPLIED)?;
        if old.as_deref()==Some(id.as_str()){return Err(APPLIED)}
        if !oid(id.trim()){return Err(APPLIED)}
        Ok(id[..7].into())
    }
    pub(super) fn publish(mut self)->Result<()>{
        let failure=if self.remove{FAILED}else{APPLIED};
        if !crate::history::files::plain(&self.lock).is_some_and(|v|v.is_file()){return Err(failure)}
        fs::rename(&self.lock,&self.file).map_err(|_|failure)?;
        self.remove=false;
        Ok(())
    }
}
const APPLIED:Failure=(StatusCode::CONFLICT,"커밋 상태가 바뀌었지만 인덱스 반영을 확인할 수 없습니다. 다시 커밋하지 말고 HEAD와 index.lock을 확인하세요.");
impl Drop for Index<'_>{
    fn drop(&mut self){if self.remove{let _=fs::remove_file(&self.lock);}}
}

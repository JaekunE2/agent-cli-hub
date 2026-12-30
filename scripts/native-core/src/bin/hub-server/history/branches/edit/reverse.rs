use super::*;
use std::time::SystemTime;
pub(in crate::history::branches) struct Saved{path:PathBuf,backup:PathBuf,stamp:SystemTime,size:u64}
impl Saved{
    pub(super) fn publish(file:NamedTempFile,s:&Snapshot,backup:PathBuf)->Result<Self>{
        let path=s.src.path.clone();
        let meta=file.persist(&path).ok().and_then(|f|f.metadata().ok()).ok_or_else(stale)?;
        Ok(Self{path,backup,stamp:meta.modified().map_err(|_|stale())?,size:meta.len()})
    }
    // An uncertain launch can already have a writer. Only restore a known failed launch.
    pub(in crate::history::branches) fn restore(self)->Option<()>{
        let current=crate::archive::file::checked(&self.path,self.size)?;
        if current.metadata().ok()?.modified().ok()?!=self.stamp{return None}
        let len=self.backup.symlink_metadata().ok()?.len();
        let mut input=crate::archive::file::checked(&self.backup,len)?;
        let mut tmp=NamedTempFile::new_in(self.path.parent()?).ok()?;
        if io::copy(&mut input,&mut tmp).ok()?!=len{return None}
        tmp.as_file().sync_all().ok()?;
        drop(current);
        tmp.persist(&self.path).ok()?;
        Some(())
    }
}

use super::*;
use std::{fs,io::{Read,Write},path::{Path,PathBuf},time::SystemTime};

#[cfg(all(test,windows))]
mod tests;
type Stamp=(SystemTime,SystemTime,u64);
const MAX:u64=32*1024*1024;
fn stamp(path:&Path)->Result<Option<Stamp>>{
    match path.symlink_metadata(){
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>Ok(None),
        _=>{
            let m=crate::history::files::plain(path).filter(|m|m.is_file()&&m.len()<=MAX).ok_or(IO)?;
            Ok(Some((m.modified().map_err(|_|IO)?,m.created().unwrap_or(SystemTime::UNIX_EPOCH),m.len())))
        }
    }
}
pub struct File{path:PathBuf,before:Option<Stamp>}
fn folder(path:&Path)->&Path{
    path.parent().filter(|p|!p.as_os_str().is_empty()).unwrap_or(Path::new("."))
}
impl File{
    pub fn open(path:impl Into<PathBuf>)->Result<Self>{
        let path=path.into();
        for p in folder(&path).ancestors().filter(|p|!p.as_os_str().is_empty()){
            crate::settings::check(p,true).map_err(|_|IO)?;
        }
        Ok(Self{before:stamp(&path)?,path})
    }
    pub fn read(&self)->Result<Option<V>>{
        let Some(data)=self.read_bytes()? else{return Ok(None)};
        Ok(Some(serde_json::from_slice(data.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&data)).map_err(|_|IO)?))
    }
    pub(crate) fn read_bytes(&self)->Result<Option<Vec<u8>>>{
        let Some((_,_,len))=self.before else{return Ok(None)};
        let mut data=Vec::new();
        fs::File::open(&self.path).and_then(|f|f.take(len+1).read_to_end(&mut data)).map_err(|_|IO)?;
        if data.len() as u64!=len||stamp(&self.path)?!=self.before{return Err(CONFLICT)}
        Ok(Some(data))
    }
    pub fn remove(self)->Result<()>{
        if self.before.is_none()||Self::open(self.path.clone())?.before!=self.before{return Err(CONFLICT)}
        fs::remove_file(self.path).map_err(|_|IO)
    }
    pub fn save(&self,v:&V)->Result<()>{
        self.save_with_retry(v,std::thread::sleep)
    }
    fn save_with_retry(&self,v:&V,mut wait:impl FnMut(std::time::Duration))->Result<()>{
        let data=serde_json::to_vec(v).map_err(|_|IO)?;
        if data.len() as u64>MAX{return Err((Code::PAYLOAD_TOO_LARGE,"저장할 데이터가 너무 큽니다."))}
        let dir=folder(&self.path);
        fs::create_dir_all(dir).map_err(|_|IO)?;
        let mut tmp=tempfile::NamedTempFile::new_in(dir).map_err(|_|IO)?;
        tmp.write_all(&data).and_then(|_|tmp.as_file().sync_all()).map_err(|_|IO)?;
        // A Windows reader can briefly block replacement. Never replay the operation.
        let mut delays=[4,12,24].into_iter();
        loop{
            if Self::open(self.path.clone())?.before!=self.before{return Err(CONFLICT)}
            if self.before.is_none(){return tmp.persist_noclobber(&self.path).map(|_|()).map_err(|_|CONFLICT)}
            match tmp.persist(&self.path){
                Ok(_)=>return Ok(()),
                Err(e) if cfg!(windows)&&matches!(e.error.raw_os_error(),Some(5|32|33))=>{
                    let ms=delays.next().ok_or(IO)?;
                    tmp=e.file;
                    wait(std::time::Duration::from_millis(ms));
                }
                Err(_)=>return Err(IO),
            }
        }
    }
}

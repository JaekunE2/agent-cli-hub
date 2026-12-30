use super::*;
use crate::library::files;
use sha2::{Digest,Sha256};
use std::{fs,io::Write,path::PathBuf};
mod walk;
#[cfg(test)] mod tests;

const LIMIT:usize=200*1024*1024;
fn unsafe_path()->Fail{fail(Code::BAD_REQUEST,"로컬 패키지의 경로, 링크와 접근 권한을 확인하세요.")}
fn changed()->Fail{fail(Code::CONFLICT,"업데이트 중 앱 데이터가 변경됐습니다. 작업이 끝난 뒤 다시 시도하세요.")}

fn root(p:&Path)->Result<PathBuf,Fail>{
    let parsed=registry::source(p.to_str().ok_or_else(unsafe_path)?).ok_or_else(unsafe_path)?;
    if Path::new(text(&parsed["path"]))!=p||!files::directory(p).unwrap_or(false){return Err(unsafe_path())}
    p.canonicalize().map_err(|_|unsafe_path())
}

fn transfer(src:&Path,dst:&Path,folders:Option<&[String]>)->Result<(Sha256,walk::Plan),Fail>{
    let (a,b)=(root(src)?,root(dst)?);
    if a.starts_with(&b)||b.starts_with(&a){return Err(unsafe_path())}
    if folders.is_none()&&fs::read_dir(dst).map_err(|_|unsafe_path())?.next().is_some(){return Err(unsafe_path())}
    let plan=walk::scan(src,folders)?;
    for dir in &plan.dirs{
        files::ensure(&dst.join(dir)).map_err(|_|unsafe_path())?;
    }
    let mut h=Sha256::new();
    for (rel,size,_) in &plan.files{
        let bytes=disk::read(&src.join(rel),*size).ok_or_else(unsafe_path)?;
        if bytes.len()!=*size{return Err(changed())}
        let file=dst.join(rel);
        if !files::directory(file.parent().ok_or_else(unsafe_path)?).unwrap_or(false){return Err(unsafe_path())}
        if folders.is_some()&&file.try_exists().map_err(|_|unsafe_path())?{
            let old=disk::read(&file,LIMIT).ok_or_else(unsafe_path)?;
            files::edit(&file,&bytes,&old).map_err(|_|changed())?;
        }else{
            let mut options=fs::OpenOptions::new();
            #[cfg(unix)]{use std::os::unix::fs::OpenOptionsExt;options.mode(0o600);}
            let mut out=options.write(true).create_new(true).open(file).map_err(|_|unsafe_path())?;
            out.write_all(&bytes).map_err(|_|unavailable())?;
        }
        if folders.is_none(){
            h.update(rel.as_bytes());
            h.update([0]);
            h.update(&bytes);
            h.update([0]);
        }
    }
    Ok((h,plan))
}
pub(super) fn stage(src:&Path,dst:&Path)->Result<String,Fail>{
    let (h,_)=transfer(src,dst,None)?;
    let digest:String=h.finalize().iter().map(|b|format!("{b:02x}")).collect();
    Ok(format!("sha256:{digest}"))
}

pub(super) struct Preserved{src:PathBuf,folders:Vec<String>,plan:walk::Plan}
impl Preserved{
    pub(super) fn verify(&self)->Result<(),Fail>{
        if !files::directory(&self.src).unwrap_or(false)||
            walk::scan(&self.src,Some(&self.folders)).map_err(|_|changed())?!=self.plan{
            return Err(changed())
        }
        Ok(())
    }
}
pub(super) fn preserve(src:&Path,dst:&Path,folders:Vec<String>)->Result<Preserved,Fail>{
    let (_,plan)=transfer(src,dst,Some(&folders))?;
    Ok(Preserved{src:src.to_owned(),folders,plan})
}

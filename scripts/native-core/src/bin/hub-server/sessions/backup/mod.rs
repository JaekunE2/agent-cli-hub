use super::*;
use std::{fs,path::{Path,PathBuf},io::{Read,Write,Seek},time::Instant};
use crate::{history::{files,files::Source,catalog},library::files as dirs};
use sha2::{Digest,Sha256};
mod gzip;
mod proof;
pub(super) use proof::Proof;
mod preview;
mod cache;
mod paths;
mod rescue;
mod api;
mod permit;
pub(crate) use api::{get,post};
const ERROR:Fail=(Code::CONFLICT,"백업 폴더, 원본 파일과 실행 상태를 확인하세요.");
const FILE:&str="data/session-backup.json";
pub(super) static ACCESS:std::sync::RwLock<()>=std::sync::RwLock::new(());
fn config()->Result<V>{
    let v=disk::File::open(FILE)?.read()?.unwrap_or_else(||json!({"folder":"","onDelete":false}));
    if !v["folder"].is_string()||!v["onDelete"].is_boolean()||
        v["onDelete"]==true&&text(&v["folder"]).is_empty(){return Err(ERROR)}
    Ok(json!({"folder":v["folder"],"onDelete":v["onDelete"]}))
}
fn target(folder:&str)->Result<PathBuf>{
    let root=dirs::absolute(folder).map_err(|_|ERROR)?;
    if !dirs::directory(&root).unwrap_or(false){return Err(ERROR)}
    let dest=root.join("Hub Session Backups");
    dirs::ensure(&dest).map_err(|_|ERROR)?;
    Ok(dest)
}
fn read_dir(b:&V)->Result<PathBuf>{
    let folder=text(&b["folder"]).trim();
    if folder.is_empty(){return target(text(&config()?["folder"]))}
    let dir=dirs::absolute(folder).map_err(|_|ERROR)?.join("Hub Session Backups");
    if !dirs::directory(&dir).unwrap_or(false){
        return Err((Code::NOT_FOUND,"지정한 폴더에서 Hub Session Backups를 찾을 수 없습니다."))
    }
    Ok(dir)
}

pub(crate) fn drive_file(b:&V)->Result<PathBuf>{
    let name=text(&b["name"]);
    if paths::parse(name).is_none(){return Err(INVALID)}
    let path=read_dir(b)?.join(name);
    paths::open(&path)?;
    Ok(path)
}

fn save(b:&V)->Result<V>{
    let folder=b["folder"].as_str().ok_or(INVALID)?.trim();
    let on=b["onDelete"].as_bool().ok_or(INVALID)?;
    if !folder.is_empty(){target(folder)?;}else if on{return Err(ERROR)}
    let file=disk::File::open(FILE)?;
    if file.read()?.is_some(){config()?;}
    let cfg=json!({"folder":folder,"onDelete":on});
    file.save(&cfg)?;
    cache::clear();
    Ok(cfg)
}
fn copy(src:&Source,cancel:Option<&api::Cancel>)->Result<Option<V>>{
    let cfg=config()?;
    if cancel.is_none()&&cfg["onDelete"]!=true{return Ok(None)}
    let dir=target(text(&cfg["folder"]))?;
    let result=gzip::copy(&dir,src,cancel)?;
    if cfg!=config()?{return Err(ERROR)}
    Ok(Some(result))
}

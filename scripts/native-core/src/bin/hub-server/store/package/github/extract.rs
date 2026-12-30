use super::*;
use crate::library::files;
use std::{collections::HashSet,fs,io::{self,Cursor,Read},sync::LazyLock};
use zip::{ZipArchive,ZipReadOptions};
#[cfg(test)]mod tests;

fn unsafe_zip()->Fail{bad("ZIP 파일의 경로, 형식과 압축 해제 크기를 확인하세요.")}
fn relative(name:&str)->Result<PathBuf,Fail>{
    static DEVICE:LazyLock<regex::Regex>=LazyLock::new(||
        regex::Regex::new(r"(?i)^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)").unwrap());
    let name=name.strip_suffix('/').unwrap_or(name);
    if name.contains('\\')||name.len()>4096||name.split('/').count()>64{return Err(unsafe_zip())}
    for part in name.split('/'){
        if matches!(part,""|"."|"..")||part.eq_ignore_ascii_case(".git")
            ||part.to_ascii_lowercase().starts_with(".env")||DEVICE.is_match(part){return Err(unsafe_zip())}
    }
    registry::relative(name).ok_or_else(unsafe_zip)
}

pub(in crate::store::package) fn unpack(dir:&Path,bytes:Vec<u8>)->Result<PathBuf,Fail>{
    let mut zip=ZipArchive::new(Cursor::new(bytes)).map_err(|_|unsafe_zip())?;
    if !(1..=4000).contains(&zip.len())||zip.has_duplicate_names()
        ||zip.has_overlapping_entries().unwrap_or(true){return Err(unsafe_zip())}
    let mut seen=HashSet::new();
    let mut remaining=200*1024*1024u64;
    for i in 0..zip.len(){
        let opts=ZipReadOptions::default().enforce_header_consistency(true);
        let entry=zip.by_index_with_options(i,opts).map_err(|_|unsafe_zip())?;
        let size=entry.size();
        let path=relative(&entry.name().map_err(|_|unsafe_zip())?)?;
        let kind=entry.unix_mode().unwrap_or(0)&0o170000;
        if size>remaining||!matches!(kind,0|0o040000|0o100000)||entry.is_symlink()
            ||!seen.insert(path.to_string_lossy().to_lowercase()){return Err(unsafe_zip())}
        remaining-=size;
        let dst=dir.join(&path);
        let folder=if entry.is_dir(){&path}else{path.parent().ok_or_else(unsafe_zip)?};
        let mut parent=dir.to_owned();
        for part in folder{
            parent.push(part);
            files::ensure(&parent).map_err(|_|unsafe_zip())?;
        }
        if entry.is_dir(){continue}
        let mut out=fs::File::create_new(dst).map_err(|_|unsafe_zip())?;
        if io::copy(&mut entry.take(size+1),&mut out).ok()!=Some(size){return Err(unsafe_zip())}
    }
    let mut roots=fs::read_dir(dir).map_err(|_|unsafe_zip())?;
    let first=roots.next().ok_or_else(unsafe_zip)?.map_err(|_|unsafe_zip())?;
    if roots.next().is_none()&&first.file_type().is_ok_and(|t|t.is_dir()){
        Ok(first.path())
    }else{Ok(dir.to_owned())}
}

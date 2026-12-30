use super::*;
use std::path::PathBuf;
mod wire;
pub use wire::{input,request};
const BAD:Fail=(Code::BAD_REQUEST,"첨부 이미지의 경로와 파일 형식을 확인하세요.");
const MAX:usize=12_000_000;

fn resolve(raw:&str,cwd:&str)->Result<(PathBuf,&'static str)> {
    let path=checked::absolute(raw).map_err(|_|BAD)?;
    let uploads=std::env::current_dir().map_err(|_|IO)?.join("uploads");
    if !(path.starts_with(uploads) || checked::absolute(cwd).is_ok_and(|root|path.starts_with(root))) ||
        !checked::directory(path.parent().ok_or(BAD)?).map_err(|_|BAD)? {return Err(BAD)}
    let ext=path.extension().and_then(|s|s.to_str()).ok_or(BAD)?.to_ascii_lowercase();
    let mime=match ext.as_str(){
        "jpg"|"jpeg"=>"image/jpeg","png"=>"image/png","webp"=>"image/webp",
        "heic"=>"image/heic","heif"=>"image/heif",_=>return Err(BAD)
    };
    if !files::plain(&path).is_some_and(|m|m.is_file()&&m.len()>0){return Err(BAD)}
    Ok((path,mime))
}

fn read(raw:&str,cwd:&str,limit:usize)->Result<(Vec<u8>,&'static str)> {
    let (path,mime)=resolve(raw,cwd)?;
    let data=checked::read(&path,limit).map_err(|_|BAD)?.ok_or(BAD)?;
    let valid=match mime {
        "image/png"=>data.starts_with(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg"=>data.starts_with(b"\xff\xd8\xff"),
        "image/webp"=>data.starts_with(b"RIFF") && data.get(8..12)==Some(b"WEBP"),
        _=>data.get(4..8)==Some(b"ftyp")
    };
    if !valid{return Err(BAD)}
    Ok((data,mime))
}

pub fn preview(q:Params)->Result<Response> {
    let raw=q.get("image").ok_or(MISSING)?;
    let mut cwd=String::new();
    if let Some(id)=q.get("id").filter(|s|!s.is_empty()) {
        let (_,doc)=record::load_doc(id)?;
        // The composer also previews files picked in this session before the first send.
        cwd=text(&doc["cwd"]).to_owned();
    }
    let (data,mime)=read(raw,&cwd,MAX).map_err(|_|MISSING)?;
    Ok(([("content-type",mime),("x-content-type-options","nosniff"),("cache-control","private, no-store")],data).into_response())
}

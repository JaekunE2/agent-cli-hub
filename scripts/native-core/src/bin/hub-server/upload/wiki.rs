use super::*;
use axum::response::{IntoResponse,Response};
use crate::library::files;
use sha2::{Digest,Sha256};

fn kind(b:&[u8])->&'static str{
    if b.starts_with(b"\x89PNG\r\n\x1a\n"){"image/png"}
    else if b.starts_with(b"\xff\xd8\xff"){"image/jpeg"}
    else if b.starts_with(b"GIF87a")||b.starts_with(b"GIF89a"){"image/gif"}
    else if b.starts_with(b"RIFF")&&b.get(8..12)==Some(b"WEBP"){"image/webp"}
    else if b.get(4..8)==Some(b"ftyp"){"video/mp4"}
    else if b.starts_with(b"\x1a\x45\xdf\xa3"){"video/webm"}
    else{"application/octet-stream"}
}

#[cfg(test)]
#[path="wiki_tests.rs"] mod tests;
const ERR:Code=Code::INTERNAL_SERVER_ERROR;
const DIR:&str="data/wiki-media";
fn key(b:&[u8])->String{crate::hex(&Sha256::digest(b))}
pub async fn save(h:HeaderMap,b:Bytes)->Result<Json<V>,Code>{
    if !crate::sessions::local(&h){return Err(Code::FORBIDDEN)}
    if b.is_empty(){return Err(Code::BAD_REQUEST)}
    tokio::task::spawn_blocking(move||{
        let id=key(&b);
        let dir=std::env::current_dir().map_err(|_|ERR)?.join(DIR);
        files::ensure(&dir).map_err(|_|ERR)?;
        let path=dir.join(&id);
        if files::create(&path,&b).is_err()&&files::read(&path,b.len()).map_err(|_|ERR)?.as_deref()!=Some(&b[..]){
            return Err(ERR)
        }
        Ok(Json(json!({"id":id,"type":kind(&b)})))
    }).await.map_err(|_|ERR)?
}

pub async fn read(h:HeaderMap,Query(q):Query<Params>)->Result<Response,Code>{
    if !crate::sessions::local(&h){return Err(Code::FORBIDDEN)}
    let id=q.get("id").filter(|v|v.len()==64&&v.bytes().all(|b|b.is_ascii_hexdigit())).ok_or(Code::BAD_REQUEST)?.clone();
    tokio::task::spawn_blocking(move||{
        let path=std::env::current_dir().map_err(|_|ERR)?.join(DIR).join(&id);
        let data=files::read(&path,16*1024*1024).map_err(|_|ERR)?.ok_or(Code::NOT_FOUND)?;
        if key(&data)!=id{return Err(ERR)}
        let mime=kind(&data);
        let mode=if mime=="application/octet-stream"{"attachment"}else{"inline"};
        Ok(([("content-type",mime),("content-disposition",mode),("x-content-type-options","nosniff"),
             ("content-security-policy","default-src 'none'; sandbox"),("cache-control","private, max-age=3600")],data).into_response())
    }).await.map_err(|_|ERR)?
}

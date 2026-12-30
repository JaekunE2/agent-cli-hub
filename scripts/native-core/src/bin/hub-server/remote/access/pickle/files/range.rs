use super::*;
use std::io::{Read,Seek,SeekFrom};
mod header;
fn span(v:&str,size:u64)->Option<(u64,u64)>{
    if v.is_empty(){return Some((0,size))}
    let (a,b)=v.strip_prefix("bytes=")?.split_once('-')?;
    let (start,end)=if a.is_empty(){(size.saturating_sub(b.parse().ok()?),size)}
    else{(a.parse().ok()?,if b.is_empty(){size}else{b.parse::<u64>().ok()?.saturating_add(1).min(size)})};
    (start<end).then_some((start,end))
}
pub(in crate::remote::access::pickle) fn send(path:&str,range:&str)->Result<Response>{
    let (id,transcript)=path.strip_suffix("/transcript").map_or((path,false),|k|(k,true));
    let db=filelist()?;
    let f=get(&db,id)?;
    let (p,dir)=if transcript{
        if f["transcript"]["status"]!="done"{return Err(COLLISION)}
        (&f["transcript"]["path"],"stt")
    }else{(&f["path"],"files")};
    let path=checked::absolute(text(p)).map_err(|_|DENY)?;
    if !path.starts_with(root()?.join(dir))||!checked::directory(path.parent().ok_or(DENY)?).unwrap_or(false){
        return Err(DENY)
    }
    let size=crate::history::files::plain(&path).filter(|m|m.is_file()).ok_or(ABSENT)?.len();
    if size>MAX as u64{return Err(FULL)}
    let Some((a,b))=span(range,size)else{
        return Ok((Code::RANGE_NOT_SATISFIABLE,[("content-range",format!("bytes */{size}"))]).into_response())
    };
    let mut file=crate::archive::file::checked(&path,size).ok_or(DENY)?;
    file.seek(SeekFrom::Start(a)).map_err(|_|IO)?;
    let mut bytes=vec![0;(b-a) as usize];
    file.read_exact(&mut bytes).map_err(|_|IO)?;
    let mut r=header::out(if transcript{"transcript.txt"}else{text(&f["name"])},bytes)?;
    if !range.is_empty(){
        *r.status_mut()=Code::PARTIAL_CONTENT;
        r.headers_mut().insert("content-range",format!("bytes {a}-{}/{size}",b-1).parse().map_err(|_|IO)?);
    }
    Ok(r)
}
#[cfg(test)]
#[test]
fn partial(){
    assert_eq!(span("bytes=2-4",10),Some((2,5)));
    assert_eq!(span("bytes=-4",10),Some((6,10)));
    assert!(span("bytes=10-",10).is_none());
    assert!(span("bytes=-0",10).is_none())
}

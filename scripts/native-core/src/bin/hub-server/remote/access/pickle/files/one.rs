use super::*;
fn content(path:&V,dir:&str,max:usize)->Result<Vec<u8>>{
    let p=checked::absolute(text(path)).map_err(|_|DENY)?;
    if !p.starts_with(root()?.join(dir))||!checked::directory(p.parent().ok_or(DENY)?).unwrap_or(false){return Err(DENY)}
    checked::read(&p,max).map_err(|_|DENY)?.ok_or(ABSENT)
}
pub(in crate::remote::access::pickle) fn one(args:&V,root:&str)->Result<V>{
    let db=filelist()?;
    let f=get(&db,text(&args["id"]))?;
    let mut out=view(f,Some(root));
    let size=f["size"].as_u64().ok_or(IO)?;
    if args["data"]!=false&&size<=5*1024*1024{
        out["data"]=STANDARD.encode(content(&f["path"],"files",5*1024*1024)?).into();
    }
    if f["transcript"]["status"]=="done"{
        let bytes=content(&f["transcript"]["path"],"stt",4*1024*1024)?;
        out["transcript_text"]=String::from_utf8(bytes).map_err(|_|IO)?.chars().take(200000).collect::<String>().into();
    }
    Ok(out)
}

use super::*;
use crate::library::files;
use std::io::Write;
pub(super) async fn fetch(headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !crate::sessions::local(&headers){return reply(Err(DENIED))}
    reply(run(&b).await)
}

fn cache(d:&Drive,path:&str)->Result<(tempfile::NamedTempFile,PathBuf)>{
    let mut dir=std::env::current_dir().map_err(|_|IO)?.join("drive-cache");
    files::ensure(&dir).map_err(|_|IO)?;
    // Cache roots are distinct even when two servers use an identical relative path.
    dir.push(&d.id);
    files::ensure(&dir).map_err(|_|IO)?;
    let mut parts=path.split('/').peekable();
    while let Some(name)=parts.next(){
        if parts.peek().is_none(){
            let draft=tempfile::NamedTempFile::new_in(&dir).map_err(|_|IO)?;
            return Ok((draft,dir.join(name)))
        }
        dir.push(name);files::ensure(&dir).map_err(|_|IO)?;
    }
    Err(BAD)
}

async fn run(b:&V)->Result<V>{
    let d=by_id(text(&b["d"]))?;
    let path=input::path(text(&b["path"]),false)?;
    if let Some(dir)=&d.local{
        let local=PathBuf::from(dir).join(path);
        return Ok(json!({"local":local}))
    }
    let req=d.request(Method::GET,"file")?.query(&[("path",&path)]);
    let mut response=client::send(req).await?;
    if response.status()!=Code::OK{return Err(DOWN)}
    let (mut temp,dest)=task(move||cache(d,&path)).await?;
    let mut total=0usize;
    while let Some(chunk)=response.chunk().await.map_err(|_|DOWN)?{
        total+=chunk.len();
        if total>2048*MIB{return Err(LIMIT)}
        temp=task(move||{temp.write_all(&chunk).map_err(|_|IO)?;Ok(temp)}).await?;
    }
    task(move||{
        let folder=dest.parent().ok_or(IO)?;
        if !files::directory(folder).map_err(|_|IO)?{return Err(IO)}
        temp.as_file().sync_all().map_err(|_|IO)?;
        let mut target=dest;
        if target.symlink_metadata().is_ok(){
            let n=target.file_name().and_then(|v|v.to_str()).ok_or(IO)?;
            target=target.with_file_name(format!("{}-{n}",crate::schedule_write::new_uuid().map_err(|_|IO)?));
        }
        temp.persist_noclobber(&target).map_err(|_|CONFLICT)?;
        Ok(json!({"local":target,"size":total}))
    }).await
}

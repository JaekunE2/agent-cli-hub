use super::*;
mod source;
pub(super) use source::snapshot;
fn home()->Check<PathBuf>{
    Ok(std::env::current_dir().map_err(|_|failed())?.join("data/floorplan-diagrams"))
}
pub(super) fn save(entries:&[V],html:&str,svg:&str)->Check<V>{
    let root=home()?;
    files::ensure(&root).map_err(|_|failed())?;
    let id=crate::schedule_write::new_uuid().map_err(|_|failed())?;
    let folder=tempfile::Builder::new().prefix(&id).rand_bytes(0).tempdir_in(&root).map_err(|_|failed())?;
    let evidence=serde_json::to_vec(entries).map_err(|_|failed())?;
    let path=folder.path().join("architecture.html");
    for (name,buf) in [("architecture.html",html.as_bytes()),("architecture.svg",svg.as_bytes()),("source.json",&evidence[..])]{
        if buf.len()>16*1024*1024{return Err(failed())}
        files::create(&folder.path().join(name),buf).map_err(|_|failed())?;
    }
    let _=folder.keep();
    Ok(json!({"id":id,"path":path,"name":"architecture.html","kind":"html","ext":"html","size":html.len()}))
}
pub(in super::super) fn fetch(q:&Params,token:&str)->Check<Response>{
    let id=q.get("id").filter(|id|crate::schedule::input::uuid(id)).ok_or_else(missing)?;
    let format=q.get("format").map_or("html",String::as_str);
    let (name,mime)=match format{
        "html"=>("architecture.html","text/html; charset=utf-8"),
        "svg"=>("architecture.svg","image/svg+xml"),
        "source"=>("source.json","application/json"),
        _=>return Err(missing())
    };
    let dir=home()?.join(id);
    if !files::directory(&dir).unwrap_or(false){return Err(missing())}
    let buf=files::read(&dir.join(name),16*1024*1024).ok().flatten().ok_or_else(missing)?;
    if format=="source"{return source::lookup(&buf,q,token)}
    let mode=if q.get("dl").is_some_and(|n|n=="1"){"attachment"}else{"inline"};
    let mut res=([("content-type",mime),("cache-control","private, no-store"),("referrer-policy","no-referrer"),
        ("content-disposition",mode),("x-content-type-options","nosniff")],buf).into_response();
    source::sandbox(&mut res)?;
    Ok(res)
}

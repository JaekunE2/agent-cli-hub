use super::*;
use tokio::sync::{Semaphore,Mutex};
static READ:Semaphore=Semaphore::const_new(4);
pub(super) static WRITE:Mutex<()>=Mutex::const_new(());
pub(crate) fn git_edit(root:&str,file:&str,old:&[u8],new:&[u8])->Option<()>{
    let _lock=WRITE.blocking_lock();
    let r=path::root(&json!({"cwd":root}),false,&[]).ok()?;
    let f=r.file(file).ok()?;
    if f.rel!=file{return None}
    path::visible(&f.full).ok()?;
    write::save(&r,&f,&json!({"expectedHash":digest(old)}),new).ok()?;
    Some(())
}
pub(crate) async fn serve(h:Hub,url:&str,q:V,headers:HeaderMap,remote:bool,write:bool)->Response{
    if url=="/api/code/search-settings"{
        if remote{return denied().into_response()}
        return everything::settings(q,write).await.unwrap_or_else(IntoResponse::into_response)
    }
    let Ok(permit)=READ.try_acquire()else{
        return fail(Code::TOO_MANY_REQUESTS,"파일 작업이 진행 중입니다. 잠시 후 다시 시도하세요.").into_response()
    };
    let terms=if remote{
        match h.host.display(&h.auth.token).await{Ok((t,_))=>t,Err(_)=>return io().into_response()}
    }else{vec![]};
    let route=url.trim_start_matches("/api/code/").to_string();
    tokio::task::spawn_blocking(move||{
        let _permit=permit;
        let _lock=write.then(||WRITE.blocking_lock());
        run(&route,q,headers,remote,write,&terms).unwrap_or_else(IntoResponse::into_response)
    }).await.unwrap_or_else(|_|io().into_response())
}
fn run(route:&str,q:V,headers:HeaderMap,remote:bool,write:bool,terms:&[V])->Result<Response>{
    let root=path::root(&q,remote,terms)?;
    let name=text(&q["path"]);
    let value=match (write,route){
        (false,"tree")=>read::tree(&root,text(&q["dir"]))?,
        (false,"file")=>read::open(&root,&root.file(name)?)?,
        (false,"history")=>history::list(&root,&root.file(name)?,text(&q["version"]))?,
        (false,"find"|"search")=>search::run(&root,&q,route=="find")?,
        (false,"preview")=>return preview::view(&root,&root.file(name)?,&q,&headers),
        (true,"operation")=>operation::run(&root,&root.file(name)?,&q)?,
        (true,"file")=>write::save(&root,&root.file(name)?,&q,q["content"].as_str().ok_or_else(bad)?.as_bytes())?,
        _=>return Err(bad())
    };
    Ok(([("cache-control","no-store")],Json(value)).into_response())
}

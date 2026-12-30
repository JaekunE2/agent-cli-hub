use super::*;
use std::sync::RwLock;
use tokio::sync::Mutex;
type Source=Arc<page::Page>;
static PAGES:RwLock<(Option<Source>,Option<Source>)>=RwLock::new((None,None));
static REFRESH:Mutex<()>=Mutex::const_new(());

pub(super) fn snapshot(version:Option<&str>)->Option<Source>{
    let pages=PAGES.read().ok()?;
    if let Some(v)=version{
        if let Some(old)=pages.1.as_ref().filter(|p|p.revision==v){return Some(old.clone())}
    }
    pages.0.clone()
}
pub(super) fn query<'a>(uri:&'a axum::http::Uri,key:&str)->Option<&'a str>{
    uri.query()?.split('&').filter_map(|s|s.split_once('=')).find(|(name,_)|*name==key).map(|(_,v)|v)
}
// Recheck on navigation, never on terminal output, status polls or every asset request.
pub(super) async fn loaded()->Option<Source>{
    let _guard=REFRESH.lock().await;
    let before=snapshot(None);
    let old=before.clone();
    let next=spawn_blocking(move||page::load(old.as_deref())).await.ok().flatten();
    let Some(next)=next else{return before};
    if let Some(old)=before.as_ref().filter(|old|old.revision==next.revision){return Some(old.clone())}
    let page=Arc::new(next);
    *PAGES.write().ok()?=(Some(page.clone()),before);
    Some(page)
}
pub(super) async fn packed(page:Source,remote:bool)->Option<Arc<relay::bundle::Release>>{
    let slot=&page.packed[usize::from(remote)];
    let source=page.clone();
    slot.get_or_try_init(||async{
        spawn_blocking(move||relay::bundle::Release::build(&source,remote))
            .await.ok().flatten().map(Arc::new).ok_or(())
    }).await.ok().cloned()
}
pub(super) async fn asset(uri:&axum::http::Uri,remote:bool)->Option<Asset>{
    let url=uri.path();
    if matches!(url,"/sakuga-core.js"|"/hub-toggle.webp"){return toggle::get(uri).await}
    let active=snapshot(query(uri,"v"));
    if url.starts_with("/hub-bundle-"){
        let page=match active{Some(p)=>p,None=>loaded().await?};
        if query(uri,"v")!=Some(&page.revision){return None}
        return packed(page,remote).await?.assets.get(url).cloned()
    }
    if let Some(file)=active.as_ref().and_then(|p|p.assets.get(url)){return Some(file.clone())}
    let path=url.to_owned();
    spawn_blocking(move||files::read(&path)).await.ok().flatten()
}

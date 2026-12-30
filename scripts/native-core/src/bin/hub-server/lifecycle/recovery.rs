use super::*;
use std::sync::Mutex;
#[path="../../../checkpoint/io.rs"] mod sql;
mod db;
mod active;
mod legacy;
mod record;
mod maintenance;
static IO:Mutex<()>=Mutex::new(());
fn unavailable()->Reply{skip("절전 목록을 안전하게 읽거나 저장하지 못했습니다. 기존 자료를 유지했습니다.")}
fn suffix()->String{
    match std::env::var("CCD_PORT").ok().and_then(|n|n.parse::<u16>().ok()).unwrap_or(7777){
        7777=>String::new(),p=>format!("-{p}")
    }
}
fn update(row:Option<(&V,bool)>)->Option<Vec<V>>{
    let _guard=IO.lock().ok()?;
    let mut store=db::Store::open(&suffix())?;
    let rows=&mut store.rows;
    let mut save=store.migrate;
    if let Some((t,persist))=row{
        let found=rows.iter().position(|r|r["id"]==t["id"]&&r["sessionId"]==t["sessionId"]);
        if let Some(index)=found{rows.remove(index);save=true}
        if persist{
            let item=record::current(t)?;
            if rows.iter().any(|v|v["id"]==t["id"]||v["sessionId"]==t["sessionId"]){return None}
            rows.push(item);
            save=true;
        }
    }
    if save{store.save()?}
    if row.is_some(){active::cancel_stale()}
    Some(store.rows)
}
pub(super) async fn store(t:&V,persist:bool)->Result<()>{
    let row=t.clone();
    spawn_blocking(move||update(Some((&row,persist))).is_some()).await.ok()
        .filter(|ok|*ok).map(|_|()).ok_or_else(unavailable)
}
pub(crate) async fn recover(h:&Hub){
    if !h.host.lifecycle{return}
    maintenance::start(h.clone());
    let Some(rows)=spawn_blocking(||update(None)).await.ok().flatten()else{
        crate::diagnostics::report("project-recovery","STATE_UNAVAILABLE");
        return
    };
    if !rows.is_empty(){
        let Some(p)=spawn_blocking(crate::history::policy::read).await.ok().flatten()else{return};
        let rows=rows.into_iter().filter(|t|!p.hidden.contains(text(&t["sessionId"]))).collect::<Vec<_>>();
        for chunk in rows.chunks(128){
            if host::call(h,"restore","restore",&V::Null,&json!(chunk),false).await.is_err(){
                eprintln!("Terminal restore deferred.");
                return
            }
        }
    }
    active::start(h.clone());
}

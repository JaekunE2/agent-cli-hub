use super::*;
mod workers;
pub(in crate::history) use workers::children;
use std::{collections::HashMap,path::{Path,PathBuf},time::SystemTime,sync::{LazyLock,Mutex}};
use rusqlite::{Connection,OpenFlags as F};
#[derive(Clone)]
pub(super) struct Row{pub title:String,pub dirs:Vec<String>}
type Stamp=(u64,SystemTime);
type Key=(PathBuf,String);
type Record=((Stamp,Option<Stamp>),Option<Row>);
static CACHE:LazyLock<Mutex<HashMap<Key,Record>>>=LazyLock::new(Default::default);
fn stamp(path:&Path)->Option<Stamp>{
    let m=files::plain(path).filter(|m|m.is_file())?;
    Some((m.len(),m.modified().ok()?))
}
fn signature(file:&Path)->Option<(Stamp,Option<Stamp>)>{
    let wal=file.with_extension("db-wal");
    let part=if wal.try_exists().ok()?{
        stamp(&file.with_extension("db-shm"))?;
        Some(stamp(&wal)?)
    }else{None};
    Some((stamp(file)?,part))
}

pub(super) fn get(src:&Source)->Option<Row>{
    let base=src.path.ancestors().nth(5)?;
    if base.parent()!=Some(&src.root)||!local::directory(base).ok()?{return None}
    let key=(base.join("conversation_summaries.db"),src.id.clone());
    let sig=signature(&key.0)?;
    if let Some((prev,row))=CACHE.lock().ok()?.get(&key){if *prev==sig{return row.clone()}}
    let data=query(&key.0,&key.1).ok()?;
    if signature(&key.0)?!=sig{return None}
    let mut cache=CACHE.lock().ok()?;
    if cache.len()>=2048{cache.clear()}
    cache.insert(key,(sig,data.clone()));
    data
}
fn open(file:&Path)->rusqlite::Result<Connection>{
    let db=Connection::open_with_flags(file,F::SQLITE_OPEN_READ_ONLY|F::SQLITE_OPEN_NOFOLLOW)?;
    db.busy_timeout(std::time::Duration::ZERO)?;
    db.execute_batch("PRAGMA query_only=ON; PRAGMA trusted_schema=OFF;")?;
    Ok(db)
}
fn query(file:&Path,id:&str)->rusqlite::Result<Option<Row>>{
    let db=open(file)?;
    let sql=|title:&str|format!("SELECT substr({title},1,160),substr(workspace_uris,1,65537) FROM conversation_summaries WHERE conversation_id=?1 LIMIT 2");
    let mut stmt=db.prepare(&sql("title")).or_else(|_|db.prepare(&sql("NULL")))?;
    let mut rows=stmt.query([id])?;
    let Some(r)=rows.next()?else{return Ok(None)};
    let title=r.get::<_,Option<String>>(0)?.unwrap_or_default().trim().to_owned();
    let raw=r.get::<_,Option<String>>(1)?.unwrap_or_default();
    let dirs=folders::parse(&raw).unwrap_or_default();
    Ok(rows.next()?.is_none().then_some(Row{title,dirs}))
}

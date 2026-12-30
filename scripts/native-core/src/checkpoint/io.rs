use rusqlite::{Connection, OpenFlags, OptionalExtension};
use std::{path::Path,time::Duration};
type Result<T>=std::result::Result<T,&'static str>;
fn unavailable(_:rusqlite::Error)->&'static str{"Terminal checkpoint database unavailable"}
fn validate(body:&str)->Result<()>{
    let v:serde_json::Value=serde_json::from_str(body).map_err(|_|"Invalid terminal checkpoint")?;
    if v["termSeq"].as_u64().is_none_or(|n|n>9_007_199_254_740_991)||
        !v["terms"].as_array().is_some_and(|rows|rows.iter().all(|t|!t["id"].is_null()))||
        !v["savedAt"].as_str().is_some_and(|s|chrono::DateTime::parse_from_rfc3339(s).is_ok()){
        return Err("Incomplete terminal checkpoint")
    }
    Ok(())
}
pub fn read_checkpoint(path:&Path)->Result<Option<String>>{
    if !path.try_exists().map_err(|_|"Cannot check database")?{return Ok(None)}
    let db=Connection::open_with_flags(path,OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(unavailable)?;
    db.busy_timeout(Duration::from_millis(250)).map_err(unavailable)?;
    let present:bool=db.query_row(
        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='checkpoint')",
        [],|row|row.get(0)).map_err(unavailable)?;
    if !present{return Ok(None)}
    let data:Option<String>=db.query_row("SELECT body FROM checkpoint WHERE id=1",[],
        |row|row.get(0)).optional().map_err(unavailable)?;
    if let Some(body)=&data{validate(body)?}
    Ok(data)
}
// A nonempty expected snapshot must still exist and match under the same transaction.
pub fn save_checkpoint(path:&Path,raw:&str,expected:Option<&str>)->Result<()>{
    validate(raw)?;
    let mut flags=OpenFlags::SQLITE_OPEN_READ_WRITE;
    if expected.unwrap_or("").is_empty(){flags|=OpenFlags::SQLITE_OPEN_CREATE}
    let mut db=Connection::open_with_flags(path,flags).map_err(unavailable)?;
    db.busy_timeout(Duration::from_millis(250)).map_err(unavailable)?;
    let tx=db.transaction().map_err(unavailable)?;
    tx.execute_batch("CREATE TABLE IF NOT EXISTS checkpoint(id INTEGER PRIMARY KEY CHECK(id=1),body TEXT NOT NULL)").map_err(unavailable)?;
    let prior:Option<String>=tx.query_row("SELECT body FROM checkpoint WHERE id=1",[],
        |row|row.get(0)).optional().map_err(unavailable)?;
    if let Some(body)=&prior{validate(body)?}
    if expected.is_some_and(|s|s!=prior.as_deref().unwrap_or("")){
        return Err("Terminal checkpoint changed")
    }
    tx.execute("INSERT INTO checkpoint(id,body) VALUES(1,?1) ON CONFLICT(id) DO UPDATE SET body=excluded.body",
        [raw]).map_err(unavailable)?;
    tx.commit().map_err(unavailable)
}

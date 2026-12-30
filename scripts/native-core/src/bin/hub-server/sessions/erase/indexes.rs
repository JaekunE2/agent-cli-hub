use super::*;
use rusqlite::{Connection,OpenFlags};
mod jsonl;
fn remove(file:&Path,id:&str,agy:bool)->Result<()>{
    if !file.try_exists().map_err(|_|IO)?{return Ok(())}
    let size=files::plain(file).filter(|m|m.is_file()).ok_or(IO)?.len();
    crate::archive::file::checked(file,size).ok_or(IO)?;
    let mut db=Connection::open_with_flags(file,OpenFlags::SQLITE_OPEN_READ_WRITE).map_err(|_|IO)?;
    db.busy_timeout(std::time::Duration::from_millis(1500)).map_err(|_|IO)?;
    if agy{db.execute_batch("PRAGMA secure_delete=ON").map_err(|_|IO)?;}
    let tx=db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate).map_err(|_|IO)?;
    let fields=if agy{&[
        ("conversations_fts","conversation_id=?1"),
        ("conversation_parents","conversation_id=?1 OR parent_id=?1"),
        ("conversation_summaries","conversation_id=?1")
    ][..]}else{&[("threads","id=?1")][..]};
    for (table,filter) in fields{
        let found:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name=?1)",
            [table],|row|row.get(0)).map_err(|_|IO)?;
        if found{tx.execute(&format!("DELETE FROM {table} WHERE {filter}"),[id]).map_err(|_|IO)?;}
    }
    tx.commit().map_err(|_|IO)
}
pub(super) fn clean(src:&Source)->Result<()>{
    if src.agent=="agy"{
        let root=src.path.ancestors().nth(5).ok_or(IO)?;
        return remove(&root.join("conversation_summaries.db"),&src.id,true)
    }
    if src.agent!="codex"{return Ok(())}
    let home=&src.root;
    if !src.path.starts_with(home.join("sessions"))&&!src.path.starts_with(home.join("archived_sessions")){return Err(IO)}
    jsonl::clean(&home.join("session_index.jsonl"),&src.id)?;
    for file in fs::read_dir(home).map_err(|_|IO)?.flatten(){
        let name=file.file_name();
        if name.to_str().and_then(|s|s.strip_prefix("state_")?.strip_suffix(".sqlite"))
            .is_some_and(|n|!n.is_empty()&&n.bytes().all(|b|b.is_ascii_digit())){
            remove(&file.path(),&src.id,false)?;
        }
    }
    Ok(())
}

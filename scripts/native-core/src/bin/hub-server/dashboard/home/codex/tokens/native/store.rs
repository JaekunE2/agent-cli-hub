use super::*;
pub(super) fn write(events:&Batch)->Result<()>{
    std::fs::create_dir_all("data").map_err(|_|IO)?;
    let mut db=Connection::open(DB).map_err(|_|IO)?;
    db.busy_timeout(Duration::from_millis(250)).map_err(|_|IO)?;
    let tx=db.transaction().map_err(|_|IO)?;
    tx.execute_batch("CREATE TABLE IF NOT EXISTS counts(k TEXT PRIMARY KEY,reset INTEGER NOT NULL,body TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS counts_reset ON counts(reset)").map_err(|_|IO)?;
    {
        let mut stmt=tx.prepare("INSERT INTO counts(k,reset,body) VALUES(?1,?2,?3)
            ON CONFLICT(k) DO UPDATE SET reset=excluded.reset,body=excluded.body WHERE counts.reset=0 AND excluded.reset>0").map_err(|_|IO)?;
        for (key,e) in events{
            let row=json!({"ts":e.at,"reset":e.end,"plan":e.plan,"model":e.model,"effort":e.effort,
                "tokens":e.tokens,"weeklyUsed":e.used});
            stmt.execute(rusqlite::params![key,e.end,row.to_string()]).map_err(|_|IO)?;
        }
    }
    tx.commit().map_err(|_|IO)
}
pub(super) fn read(data:&mut ledger::Data,week:bool,now:i64)->Result<()>{
    let db=Connection::open_with_flags(DB,OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|_|IO)?;
    db.busy_timeout(Duration::from_millis(250)).map_err(|_|IO)?;
    let mut stmt=db.prepare("SELECT k,body FROM counts WHERE reset BETWEEN ?1 AND ?2").map_err(|_|IO)?;
    let range=if week{[now/1000+1,now/1000+WEEK]}else{[0,i64::MAX]};
    let mut rows=stmt.query(range).map_err(|_|IO)?;
    let mut latest=0;
    while let Some(row)=rows.next().map_err(|_|IO)?{
        let (key,body):(String,String)=(row.get(0).map_err(|_|IO)?,row.get(1).map_err(|_|IO)?);
        if body.len()>4096||key.len()>1024||data.events.len()>250_000{return Err(IO)}
        let e=ledger::decode(&serde_json::from_str(&body).map_err(|_|IO)?).ok_or(IO)?;
        latest=latest.max(e.at);
        if data.events.get(&key).is_none_or(|old|old.end==0&&e.end>0){data.events.insert(key,e);}
    }
    if latest>stamp(text(&data.collected)).unwrap_or(0){
        data.collected=json!(chrono::DateTime::from_timestamp_millis(latest).map(|d|d.to_rfc3339()));
    }
    Ok(())
}

use super::*;
use std::sync::LazyLock;
use rusqlite::{Connection,OpenFlags};
type Batch=HashMap<String,Event>;
static PENDING:LazyLock<Mutex<Batch>>=LazyLock::new(Default::default);
static WRITER:Mutex<()>=Mutex::new(());
const DB:&str="data/codex-cli-token-events.sqlite3";
mod store;
pub(super) fn enqueue(rows:Vec<(String,Event)>){
    let Ok(mut queue)=PENDING.lock()else{return};
    let first=queue.is_empty();
    for (key,row) in rows{
        if queue.len()>=65_536{break}
        if queue.get(&key).is_none_or(|old|old.end==0&&row.end>0){queue.insert(key,row);}
    }
    drop(queue);
    if first{
        if let Ok(runtime)=tokio::runtime::Handle::try_current(){
            runtime.spawn(async{
                tokio::time::sleep(Duration::from_millis(100)).await;
                let _=tokio::task::spawn_blocking(flush).await;
            });
        }
    }
}
fn check()->Result<()>{
    for tail in ["","-journal","-wal","-shm"]{
        let path=PathBuf::from(format!("{DB}{tail}"));
        if !crate::settings::check(Path::new("data"),true).map_err(|_|IO)?{continue}
        match path.symlink_metadata(){
            Err(e)if e.kind()==std::io::ErrorKind::NotFound=>{},
            _=>if !crate::history::files::plain(&path).is_some_and(|m|m.is_file()){return Err(IO)}
        }
    }
    Ok(())
}
pub(super) fn flush()->Result<()>{
    let _lock=WRITER.lock().map_err(|_|IO)?;
    let rows=std::mem::take(&mut *PENDING.lock().map_err(|_|IO)?);
    if rows.is_empty(){return Ok(())}
    if check().and_then(|_|store::write(&rows)).is_err(){
        let mut pending=PENDING.lock().map_err(|_|IO)?;
        for (k,v) in rows{pending.entry(k).or_insert(v);}
        return Err(IO)
    }
    Ok(())
}
pub(super) fn append(data:&mut ledger::Data,week:bool,now:i64)->Result<()>{
    flush()?;
    check()?;
    if Path::new(DB).try_exists().map_err(|_|IO)?{
        store::read(data,week,now)?
    }
    Ok(())
}

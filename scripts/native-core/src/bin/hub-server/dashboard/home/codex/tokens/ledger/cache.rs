use super::*;
use std::{sync::{Arc,LazyLock},time::SystemTime};
type Stamp=(SystemTime,SystemTime,u64);
static FILES:LazyLock<Mutex<HashMap<String,(Stamp,Arc<V>)>>>=LazyLock::new(Default::default);

fn stamp(path:&str)->Result<Option<Stamp>>{
    let p=Path::new(path);
    if !crate::settings::check(Path::new("data"),true).map_err(|_|IO)?{return Ok(None)}
    if !crate::settings::check(p.parent().ok_or(IO)?,true).map_err(|_|IO)?{return Ok(None)}
    if !p.try_exists().map_err(|_|IO)?{return Ok(None)}
    let m=crate::history::files::plain(p).filter(|m|m.is_file()).ok_or(IO)?;
    Ok(Some((m.modified().map_err(|_|IO)?,m.created().unwrap_or(SystemTime::UNIX_EPOCH),m.len())))
}
// Reuse a bounded number of unchanged month shards. Validate replacement and truncation.
pub(super) fn read(path:&str)->Result<Option<Arc<V>>>{
    let Some(before)=stamp(path)?else{return Ok(None)};
    let mut files=FILES.lock().map_err(|_|IO)?;
    if let Some((_,data))=files.get(path).filter(|(old,_)|*old==before){
        return Ok(Some(data.clone()))
    }
    let data=Arc::new(File::open(path).and_then(|f|f.read()).map_err(|_|IO)?.ok_or(IO)?);
    if stamp(path)?!=Some(before){return Err(IO)}
    files.remove(path);
    let max=8*1024*1024;
    if before.2<=max{
        if files.len()>=4||files.values().map(|(s,_)|s.2).sum::<u64>()+before.2>max{files.clear()}
        files.insert(path.to_owned(),(before,data.clone()));
    }
    Ok(Some(data))
}

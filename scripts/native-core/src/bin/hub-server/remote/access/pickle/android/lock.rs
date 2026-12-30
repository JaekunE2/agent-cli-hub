use super::*;
use std::{collections::HashSet,sync::LazyLock,net::SocketAddrV4};
static OWNED:LazyLock<Mutex<HashSet<SocketAddrV4>>>=LazyLock::new(||Mutex::new(HashSet::new()));
pub(super) struct Lease(SocketAddrV4);
impl Drop for Lease{
    fn drop(&mut self){
        if let Ok(mut owned)=OWNED.lock(){owned.remove(&self.0);}
    }
}
pub(super) fn acquire(d:&Device)->Result<Lease>{
    if !OWNED.lock().map_err(|_|IO)?.insert(d.addr){return Err(BUSY)}
    Ok(Lease(d.addr))
}
pub(super) fn busy(d:&Device)->bool{
    OWNED.lock().map_or(true,|set|set.contains(&d.addr))
}

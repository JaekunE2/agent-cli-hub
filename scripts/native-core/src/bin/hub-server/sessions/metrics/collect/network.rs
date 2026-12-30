use std::{collections::HashMap,mem::{offset_of,size_of}};
use windows_sys::Win32::{Foundation::ERROR_INSUFFICIENT_BUFFER,NetworkManagement::IpHelper::*,
    Networking::WinSock::{AF_INET,AF_INET6}};
pub(super) type Counts=HashMap<u32,(u32,u32)>;

mod details;
pub(super) use details::Snapshot;
fn count(buf:&[u32],v6:bool,counts:&mut Snapshot)->Option<()>{
    let [start,stride,state,pid]=if v6{
        [offset_of!(MIB_TCP6TABLE_OWNER_PID,table),size_of::<MIB_TCP6ROW_OWNER_PID>(),
         offset_of!(MIB_TCP6ROW_OWNER_PID,dwState),offset_of!(MIB_TCP6ROW_OWNER_PID,dwOwningPid)]
    }else{
        [offset_of!(MIB_TCPTABLE_OWNER_PID,table),size_of::<MIB_TCPROW_OWNER_PID>(),
         offset_of!(MIB_TCPROW_OWNER_PID,dwState),offset_of!(MIB_TCPROW_OWNER_PID,dwOwningPid)]
    }.map(|n|n/4);
    let n=*buf.first()? as usize;
    let rows=buf.get(start..)?.chunks_exact(stride);
    if n>rows.len(){return None}
    for row in rows.take(n){
        if row[pid]==0{continue}
        counts.note(row[pid],row[state] as i32,v6,row);
    }
    Some(())
}
fn sample(v6:bool,counts:&mut Snapshot)->Option<()>{
    let family=if v6{AF_INET6}else{AF_INET};
    let mut bytes=16*1024u32;
    for _ in 0..3{
        if !(4..=8*1024*1024).contains(&bytes){return None}
        let mut data=vec![0u32;bytes.div_ceil(4) as usize];
        // DWORD storage provides the alignment of both OWNER_PID tables.
        let code=unsafe{GetExtendedTcpTable(data.as_mut_ptr().cast(),&mut bytes,0,
            u32::from(family),TCP_TABLE_OWNER_PID_ALL,0)};
        if code==ERROR_INSUFFICIENT_BUFFER{continue}
        if code!=0{return None}
        return count(&data,v6,counts)
    }
    None
}
pub(super) fn read()->Option<Snapshot>{
    let mut counts=Snapshot::default();
    counts.registered=crate::remote::servers::registered_addresses();
    sample(false,&mut counts)?;
    sample(true,&mut counts)?;
    Some(counts)
}
#[cfg(test)] mod tests;

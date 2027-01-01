use std::mem::{offset_of,size_of};
use windows_sys::Win32::{Foundation::ERROR_INSUFFICIENT_BUFFER,NetworkManagement::IpHelper::*,Networking::WinSock::AF_INET};

pub(super) fn owner(port:u16,client:Option<u16>)->Option<u32>{
    let mut bytes=16*1024u32;
    for _ in 0..3{
        if !(4..=8*1024*1024).contains(&bytes){return None}
        let mut data=vec![0u32;bytes.div_ceil(4) as usize];
        // The IPv4 OWNER_PID table consists of DWORDs. No pointers escape the call.
        let code=unsafe{GetExtendedTcpTable(data.as_mut_ptr().cast(),&mut bytes,0,
            u32::from(AF_INET),TCP_TABLE_OWNER_PID_ALL,0)};
        if code==ERROR_INSUFFICIENT_BUFFER{continue}
        if code!=0{return None}
        return select(&data,port,client)
    }
    None
}

// Check the listening socket before connecting, then the server's exact TCP pair.
fn select(data:&[u32],port:u16,client:Option<u16>)->Option<u32>{
    let n=*data.first()? as usize;
    let rows=data.get(offset_of!(MIB_TCPTABLE_OWNER_PID,table)/4..)?.chunks_exact(size_of::<MIB_TCPROW_OWNER_PID>()/4);
    if n>rows.len(){return None}
    let mut found=None;
    for row in rows.take(n){
        let &[state,local,src,remote,dst,pid]=row else{return None};
        if u16::from_be(src as u16)!=port{continue}
        match client{
            None if state as i32==MIB_TCP_STATE_LISTEN=>{},
            Some(p) if state as i32==MIB_TCP_STATE_ESTAB&&u16::from_be(dst as u16)==p&&remote.to_ne_bytes()==[127,0,0,1]=>{},
            _=>continue,
        }
        if pid==0||local.to_ne_bytes()!=[127,0,0,1]||found.is_some(){return None}
        found=Some(pid);
    }
    found
}

#[cfg(test)]
#[test]
fn only_unique_loopback_owner(){
    let ip=u32::from_ne_bytes([127,0,0,1]);
    let port=|n:u16|u32::from(n.to_be());
    let mut data=vec![2,MIB_TCP_STATE_LISTEN as u32,ip,port(8080),0,0,21,
        MIB_TCP_STATE_ESTAB as u32,ip,port(8080),ip,port(9031),22];
    assert_eq!(select(&data,8080,None),Some(21));
    assert_eq!(select(&data,8080,Some(9031)),Some(22));
    assert_eq!(select(&data,8080,Some(9032)),None);
    data[2]=0;
    assert_eq!(select(&data,8080,None),None);
    data[2]=ip;
    data[7]=MIB_TCP_STATE_LISTEN as u32;
    assert_eq!(select(&data,8080,None),None);
}

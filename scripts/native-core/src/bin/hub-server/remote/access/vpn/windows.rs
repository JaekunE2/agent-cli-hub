use super::*;
use windows_sys::Win32::{Foundation::ERROR_BUFFER_OVERFLOW,NetworkManagement::{IpHelper::*,Ndis::IfOperStatusUp},
    Networking::WinSock::*};
use std::{mem::size_of,net::{Ipv4Addr,Ipv6Addr},ptr};
unsafe fn ip(s:SOCKET_ADDRESS)->Option<IpAddr>{
    let n=usize::try_from(s.iSockaddrLength).ok()?;
    if s.lpSockaddr.is_null()||n<size_of::<SOCKADDR>(){return None}
    match (*s.lpSockaddr).sa_family{
        AF_INET if n>=size_of::<SOCKADDR_IN>()=>{
            let v=(*s.lpSockaddr.cast::<SOCKADDR_IN>()).sin_addr.S_un.S_addr;
            Some(Ipv4Addr::from(v.to_ne_bytes()).into())
        }
        AF_INET6 if n>=size_of::<SOCKADDR_IN6>()=>{
            let v=(*s.lpSockaddr.cast::<SOCKADDR_IN6>()).sin6_addr.u.Byte;
            Some(Ipv6Addr::from(v).into())
        }
        _=>None,
    }
}
pub(super) fn read(o:&mut Options){
    let mut size=15_360u32;
    for _ in 0..3{
        if !(8..=4_194_304).contains(&size){return}
        let mut data=vec![0u64;size.div_ceil(8) as usize];
        let mut p=data.as_mut_ptr().cast::<IP_ADAPTER_ADDRESSES_LH>();
        // All returned pointers, names and unicast records belong to data until it is dropped.
        unsafe{
            let rc=GetAdaptersAddresses(AF_UNSPEC as u32,0,ptr::null(),p,&mut size);
            if rc==ERROR_BUFFER_OVERFLOW{continue}
            if rc!=0{return}
            while let Some(a)=p.as_ref(){
                p=a.Next;
                if a.OperStatus!=IfOperStatusUp||a.FriendlyName.is_null(){continue}
                let Some(n)=(0..=256).find(|&i|*a.FriendlyName.add(i)==0)else{continue};
                let name=String::from_utf16_lossy(std::slice::from_raw_parts(a.FriendlyName,n));
                let mut u=a.FirstUnicastAddress;
                while let Some(row)=u.as_ref(){
                    if let Some(addr)=ip(row.Address){add(o,&name,addr)}
                    u=row.Next;
                }
            }
        }
        return
    }
}

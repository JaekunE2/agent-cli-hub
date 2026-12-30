use super::*;
use std::net::IpAddr;
#[derive(Default)]
pub(in super::super) struct Snapshot{
    pub counts:Counts,
    pub ports:HashMap<u32,Vec<u16>>,
    pub hosts:HashMap<u32,Vec<String>>,
    pub(super) registered:HashMap<IpAddr,String>
}
impl Snapshot{
    pub(super) fn note(&mut self,pid:u32,state:i32,v6:bool,row:&[u32]){
        match state{
            MIB_TCP_STATE_ESTAB=>{
                self.counts.entry(pid).or_default().0+=1;
                if self.registered.is_empty(){return}
                let addr=if v6{
                    let start=offset_of!(MIB_TCP6ROW_OWNER_PID,ucRemoteAddr)/4;
                    let mut bytes=[0u8;16];
                    for (out,n) in bytes.chunks_exact_mut(4).zip(&row[start..]){
                        out.copy_from_slice(&n.to_ne_bytes());
                    }
                    IpAddr::from(bytes).to_canonical()
                }else{
                    IpAddr::from(row[offset_of!(MIB_TCPROW_OWNER_PID,dwRemoteAddr)/4].to_ne_bytes())
                };
                if let Some(id)=self.registered.get(&addr){
                    let names=self.hosts.entry(pid).or_default();
                    if !names.contains(id){names.push(id.clone());}
                }
            }
            MIB_TCP_STATE_LISTEN=>{
                self.counts.entry(pid).or_default().1+=1;
                let off=if v6{offset_of!(MIB_TCP6ROW_OWNER_PID,dwLocalPort)}
                    else{offset_of!(MIB_TCPROW_OWNER_PID,dwLocalPort)};
                let port=u16::from_be(row[off/4] as u16);
                if (1..49152).contains(&port){self.ports.entry(pid).or_default().push(port)}
            }
            _=>{}
        }
    }
}

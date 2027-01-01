use super::*;
use std::{net::{IpAddr,SocketAddr},collections::BTreeMap};
type Options=BTreeMap<String,Vec<IpAddr>>;
#[cfg(windows)]mod windows;
pub(super) fn interfaces()->Options{
    let mut options=Options::from([("auto".into(),Vec::new())]);
    #[cfg(windows)]windows::read(&mut options);
    options
}
pub(super) fn tailscale(ip:IpAddr)->bool{
    match ip{
        IpAddr::V4(v)=>matches!(v.octets(),[100,64..=127,_,_]),
        IpAddr::V6(v)=>v.segments()[..3]==[0xfd7a,0x115c,0xa1e0],
    }
}
fn add(o:&mut Options,name:&str,ip:IpAddr){
    let key=name.to_ascii_lowercase();
    let vpn=["tailscale","wireguard","netbird","zerotier","openvpn"].iter().any(|v|key.contains(v))||
        key.strip_prefix("wg").is_some_and(|v|!v.is_empty()&&v.bytes().all(|b|b.is_ascii_digit()));
    if !vpn{return}
    let tail=tailscale(ip);
    if tail&&key.contains("tailscale"){o.entry("auto".into()).or_default().push(ip)}
    if tail||matches!(ip,IpAddr::V4(v) if v.is_private()){
        o.entry(name.into()).or_default().push(ip)
    }
}
pub(super) type List=BTreeMap<SocketAddr,Arc<Gate>>;
pub(super) async fn prepare(h:&Hub,current:&List,ips:&[IpAddr],port:u16)->Result<(List,Vec<(Arc<Gate>,TcpListener)>)>{
    let mut gates=List::new();
    let mut listeners=vec![];
    for &ip in ips{
        let addr=SocketAddr::new(ip,port);
        if gates.contains_key(&addr){continue}
        if let Some(g)=current.get(&addr).filter(|g|!g.stopped()){
            gates.insert(addr,g.clone());
            continue
        }
        let server=TcpListener::bind(addr).await.map_err(|_|(Code::CONFLICT,"포트와 VPN 연결을 확인하세요."))?;
        let gate=Gate::new(h.clone(),Mode::Private,format!("http://{addr}"))?;
        listeners.push((gate.clone(),server));
        gates.insert(addr,gate);
    }
    Ok((gates,listeners))
}
#[cfg(test)]
#[test]
fn vpn_addresses_only(){
    let mut o=Options::new();
    for name in ["Wi-Fi","Tailscale","wg0"]{
        for ip in ["100.64.0.1","192.168.1.1","192.0.2.1","127.0.0.1"]{add(&mut o,name,ip.parse().unwrap())}
    }
    assert_eq!(o["auto"].len(),1);
    assert_eq!(o["wg0"].len(),2);
    assert!(!o.contains_key("Wi-Fi"))
}

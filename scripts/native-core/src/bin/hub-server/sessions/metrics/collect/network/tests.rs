use super::*;
#[test]
fn only_established_and_listening_owners_are_counted(){
    let mut counts=Snapshot::default();
    let ip=[192,0,2,5];
    counts.registered.insert(std::net::IpAddr::from(ip),"fixture".into());
    let ipv4=[3,5,0,0,u32::from_ne_bytes(ip),0,7, 2,0,8080u16.to_be() as u32,0,0,7, 11,0,0,0,0,8];
    assert!(count(&ipv4[..12],false,&mut counts).is_none());
    count(&ipv4,false,&mut counts).unwrap();
    let mut v6=[0;15];
    v6[0]=1; v6[13]=5; v6[14]=7;
    count(&v6,true,&mut counts).unwrap();
    v6[13]=2;v6[6]=7000u16.to_be() as u32;
    count(&v6,true,&mut counts).unwrap();
    assert_eq!(counts.ports[&7],vec![8080,7000]);
    assert_eq!(counts.hosts[&7],vec!["fixture"]);
    assert_eq!(counts.counts,Counts::from([(7,(2,2))]));
}

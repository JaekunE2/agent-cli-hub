use super::*;
#[test]
fn approval_follows_only_the_registered_target(){
    let mut d=json!({"id":"phone","target":"100.91.2.2:8900","socks":"127.0.0.1:1100","token":"synthetic"});
    let x=load(&d,1,&V::Null).unwrap();
    assert_eq!(x.scope,"off");
    let grant=json!({"phone":{"scope":"remote","stamp":x.stamp}});
    assert_eq!(load(&d,1,&grant).unwrap().scope,"remote");
    for (field,value) in [("target","100.91.2.3:8900"),("socks","127.0.0.1:1101"),("token","new")]{
        let mut changed=d.clone();changed[field]=value.into();
        assert_eq!(load(&changed,1,&grant).unwrap().scope,"off");
    }
    for target in ["203.0.113.52:9000","127.0.0.1:7777","10.1.2.3:7792","127.0.0.1:1","hostname","[::]:8888"]{
        d["target"]=target.into();
        assert!(load(&d,1,&grant).is_err())
    }
    assert!(address("192.168.1.8:8000",true).is_err());
}

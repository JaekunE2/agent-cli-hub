use super::*;
fn device()->V{json!({"host":"local","index":0,"key":"local:0","totalMB":24000,"usedMB":1000,"tempC":44})}
#[test]
fn units_and_malformed_input(){
    for (s,v) in [("1h30m",90),("1.5h",90),("30",30)]{assert_eq!(parse::duration(&json!(s)),Ok(v))}
    for (s,v) in [("1G",1024),("8 GiB",8192),(".5G",512),("8M",8)]{assert_eq!(parse::memory(&json!(s)),Ok(v))}
    for s in ["-1G","1e3","??","not-a-number"]{assert!(parse::memory(&json!(s)).is_err())}
    for bad in ["local:1:2","x@host","-1","local:"]{assert!(request::key(bad).is_err())}
}
#[test]
fn no_grant_over_reserved_or_thermal_limits(){
    let mut s=json!({"tickets":[]});
    let b=json!({"gpu":"0","mem":"12G","heartbeat":true,"est":"2h"});
    let cfg=json!({});
    for i in 0..2{request::add(&mut s,&b,request::spec(&b).unwrap(),1000+i).unwrap();}
    schedule::run(&mut s,&cfg,&[device()],1020).unwrap();
    assert_eq!(s["tickets"][0]["status"],"granted");
    assert_eq!(s["tickets"][1]["position"],1);
    let id=s["tickets"][0]["id"].clone();
    assert!(action::change(&mut s,"release",&json!({"id":id,"expectedStatus":"waiting"}),2000).is_err());
    action::change(&mut s,"heartbeat",&json!({"id":id,"childPid":2500}),2000).unwrap();
    action::change(&mut s,"release",&json!({"id":id,"expectedStatus":"granted"}),3000).unwrap();
    for temp in [86,82,75]{
        let mut g=device();
        g["tempC"]=temp.into();
        schedule::run(&mut s,&cfg,&[g],3010).unwrap();
        assert_eq!(s["tickets"][1]["status"],if temp==75{"granted"}else{"waiting"});
    }
    assert_eq!(s["tickets"][0]["status"],"released")
}
#[test]
fn remote_assignment_requires_opt_in(){
    let g=json!({"key":"test:0","host":"test","auto":true,"passwordOnly":true});
    for q in ["any","auto","local:0"]{assert!(!devices::targets(&json!({"gpu":q}),&g))}
    assert!(devices::targets(&json!({"gpu":"auto","passwordSsh":true}),&g))
}

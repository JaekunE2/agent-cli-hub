use super::*;
pub(in crate::remote::access::pickle) fn verify(h:&Hub){
    let input=json!({"prompt":"sample","task":"P1"});
    let item=request::create(h,&input).unwrap();
    let id=text(&item["id"]);
    let path=ticket(id).unwrap();
    let mut v=path.read().unwrap().unwrap();
    assert_eq!(v["status"],"pending");
    v["status"]="approved".into();v["seal"]="untrusted".into();
    path.save(&v).unwrap();
    monitor::pending(h);
    let row=||rows(&db().unwrap()["reqs"]).iter().find(|x|x["id"]==id).unwrap().clone();
    assert_eq!(row()["status"],"pending");
    let mut v=row();
    let digest=seal(&v).unwrap();
    v["prompt"]="different".into();
    assert_ne!(digest,seal(&v).unwrap());
    let path=ticket(id).unwrap();
    let mut v=path.read().unwrap().unwrap();
    v["status"]="denied".into();v["seal"]=digest.into();
    path.save(&v).unwrap();
    monitor::pending(h);
    assert_eq!(row()["status"],"denied");
    assert!(ticket("S../bad").is_err())
}

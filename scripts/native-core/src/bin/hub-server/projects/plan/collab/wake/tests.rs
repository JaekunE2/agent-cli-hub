use super::*;
fn member()->V{json!({"sessionId":"sender","taskId":"x","agent":"codex"})}
#[test]
fn never_repeat_or_retarget_a_received_message(){
    let p=json!({"id":"p","tasks":[{"id":"x","stage":"doing","lastSessionId":"sender",
        "lastRun":{"termId":"1","runId":"r","startedAt":9,"agent":"codex"}}]});
    let mut t=json!({"id":"1","projectTask":{"projectId":"p","taskId":"x","runId":"r"},
        "agent":"codex","sessionId":"sender","startedAt":9,"status":"idle"});
    let mut b=json!({"team":{"since":30,"sessions":{}},"messages":[
        {"id":"m","from":{"sessionId":"reader"},"to":member(),"createdAt":33,"kind":"question","status":"delivered"}]});
    {
        let mut c=Room{p:&p,b:&mut b,terms:std::slice::from_ref(&t),people:vec![member()],at:9000,remote:false};
        let r=pick(&mut c).unwrap();
        assert_eq!(r["message"]["id"],"m");
        assert!(pick(&mut c).unwrap()["row"].is_null());
        let mut swapped=r.clone();
        swapped["row"]["startedAt"]=json!(7);
        assert!(confirm(&mut c,&swapped,false).is_err());
        assert!(confirm(&mut c,&r,false).is_ok());
        confirm(&mut c,&r,true).unwrap();
        c.at+=9000;
        assert!(pick(&mut c).unwrap()["row"].is_null());
        assert!(confirm(&mut c,&r,true).is_err());
        let mut msg=c.b["messages"][0].clone();
        for k in ["stale","delegate","old","self","wrong"]{
            msg["id"]=json!(k);
            let mut next=msg.clone();
            match k{
                "stale"=>next["stale"]=json!(true),
                "delegate"=>next["purpose"]=json!(k),
                "old"=>next["createdAt"]=json!(30),
                "self"=>next["from"]=member(),
                _=>next["to"]["taskId"]=json!("other")
            }
            c.b["messages"].as_array_mut().unwrap().push(next);
        }
        assert!(pick(&mut c).unwrap()["row"].is_null());
    }
    t["startedAt"]=json!(77);
    let c=Room{p:&p,b:&mut b,terms:&[t],people:vec![member()],at:90000,remote:false};
    assert!(rows_for(&c).is_empty());
}

use super::*;
mod fixture;
fn row()->V{
    json!({"id":"1","agent":"codex","sessionId":"00000000-0000-4000-8000-000000000000",
        "startedAt":4,"pid":8,"operator":false,"lastOutputAt":20,"model":"gpt-5","effort":"low"})
}

#[test]
fn legacy_screen_requires_matching_identity_and_visible_status(){
    let mut body=row();
    let id=Target::from_row(&body).unwrap();
    body["ok"]=json!(true);
    body["lines"]=json!(["? for shortcuts · gpt-5.3 high · 90% left"]);
    assert!(screen::extract(&body,&id).is_none());
    for lines in [
        json!(["Model changed to gpt-5.4"]),json!(["› gpt-5.4 high · full access"]),
        json!(["› draft","gpt-5.4 high · full access"]),json!(["~~~","? for shortcuts · gpt-5.4 high · 75% left"]),
        json!(["gpt-5.4 high · full access","›"]),json!(["gpt-5.4 high · full access"]),
        json!(["~~~","? for shortcuts · gpt-5.4 high · 75% left","~~~"]),
    ]{
        body["inputLines"]=lines;
        assert_eq!(screen::extract(&body,&id),Some(json!({})));
    }
    body["inputLines"]=json!(["› Improve documentation","GPT-6.3-Astra max · folder","95% left · ? for shortcuts"]);
    assert_eq!(screen::extract(&body,&id),Some(json!({"model":"gpt-6.3-astra","effort":"max"})));
    body["inputLines"]=json!(["›","GPT-6.3-Astra medium · folder","? for shortcuts"]);
    assert_eq!(screen::extract(&body,&id),Some(json!({"model":"gpt-6.3-astra","effort":"medium"})));
    body["inputLines"]=json!(["›","GPT-6.3-Astra max · D:\\repo · 75% left"]);
    assert_eq!(screen::extract(&body,&id),Some(json!({"model":"gpt-6.3-astra","effort":"max"})));
    for (k,v) in [("pid",json!(3)),("startedAt",json!(9)),("agent",json!("agy")),("exited",json!(0)),
        ("operator",json!(true)),("modelObserved",json!(true)),("remoteRun",json!(true)),
        ("sessionId",json!("00000000-0000-4000-8000-000000000001"))]{
        let mut changed=body.clone();
        changed[k]=v;
        assert!(screen::extract(&changed,&id).is_none(),"{k}");
    }
}

#[test]
fn legacy_observations_skip_native_idle_pending_and_rebound_terms(){
    let mut info=json!({"snapshot":true,"quickApproval":true});
    assert!(Cache::new(&info).0.is_some());
    info["modelObservation"]=json!(true);
    assert!(Cache::new(&info).0.is_none());
    let mut batch=Batch::default();
    let now=Instant::now();
    let mut terms=[row()];
    let id=batch.plan(&mut terms,now).pop().unwrap();
    assert!(batch.plan(&mut terms,now).is_empty());
    batch.samples.get_mut(&id).unwrap().record(Some(json!({"model":"gpt-5.4"})));
    batch.running=false;
    let later=now+Duration::from_secs(4);
    assert!(batch.plan(&mut terms,later).is_empty());
    assert_eq!(terms[0]["model"],"gpt-5.4");
    assert_eq!(terms[0]["effort"],"");
    assert_eq!(terms[0]["modelObserved"],true);
    terms[0]=row();
    terms[0]["lastOutputAt"]=json!(28);
    assert!(batch.plan(&mut terms,now).is_empty());
    terms[0]=row();
    terms[0]["startedAt"]=json!(12);
    assert_eq!(batch.plan(&mut terms,later).len(),1);
    assert_eq!(terms[0]["model"],"gpt-5");
}

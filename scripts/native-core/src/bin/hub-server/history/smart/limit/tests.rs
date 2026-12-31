use super::*;
#[test]
fn steering_is_one_group(){
    let mut rows=vec![json!({"status":"running","startedAt":10})];
    for t in (2..=10).rev(){
        rows.push(json!({"status":"answered","startedAt":t-1,"endedAt":t,"steeredAt":t}));
    }
    let mut book=json!({"recent":rows});
    trim(&mut book);
    assert_eq!(book["recent"].as_array().unwrap().len(),10);
}
#[test]
fn keeps_three_groups_and_drops_old_bodies(){
    let mut rows=vec![json!({"requestId":"active","status":"running","startedAt":41000})];
    for i in (1..=40).rev(){
        let t=i*1000;
        rows.push(json!({"agent":"codex","channel":"terminal","status":"done","source":i,
            "startedAt":t,"endedAt":t+800,"percent":100,"requestId":i.to_string(),
            "history":[{"message":"[Test] details"}],
            "waits":[{"start":t+200,"end":t+300},{"start":t+100,"end":t+250}]}))
    }
    rows.push(json!({"requestId":"open","status":"waiting","startedAt":0}));
    let mut b=json!({"recent":rows,"currentId":"active"});
    trim(&mut b);
    let recent=b["recent"].as_array().unwrap();
    assert_eq!(recent.len(),4);
    assert_eq!(recent[3]["requestId"],"open");
    let times=b["timings"].as_array().unwrap();
    assert_eq!(times.len(),21);
    assert_eq!(times[0]["waitMs"],200);
    assert_eq!(times[0]["phase"],"test");
    assert!(!b["timings"].to_string().contains("details"));
    let before=b.clone();
    trim(&mut b);
    assert_eq!(b,before)
}

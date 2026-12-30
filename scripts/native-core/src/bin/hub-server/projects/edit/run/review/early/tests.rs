use super::*;
use std::{fs::File,time::{Duration,SystemTime}};
#[tokio::test]
async fn early_checks_bind_exact_run_file_target_and_prevent_duplicate_reviews(){
    let root=tempfile::tempdir().unwrap();
    let dir=root.path().to_str().unwrap();
    let mut p=json!({"id":"p","cwd":dir,"earlyChecks":false});
    let mut t=json!({"id":"a","worktreePath":dir,"lastRun":{"runId":"test","startedAt":1},
        "checks":["[src.rs] tested","[src.rs] tested again","[other.rs] none","[secret.json] not public","all"],
        "writePaths":["src.rs","other.rs","secret.json"]});
    assert!(!eligible(&p,&t));
    p["earlyChecks"]=json!(true);
    assert!(eligible(&p,&t));
    let target=json!({"agent":"local","model":"fixture"});
    let k=snapshot::basis(&p,&t,&target,"head");
    let names=vec!["src.rs".to_owned(),"secret.json".to_owned()];
    for path in ["src.rs","secret.json","other.rs"]{
        std::fs::write(root.path().join(path),"public").unwrap();
    }
    assert!(snapshot::collect(&p,&t,&names,&k,"").is_none());
    for path in &names{
        File::options().write(true).open(root.path().join(path)).unwrap()
            .set_modified(SystemTime::now()-Duration::from_secs(4)).unwrap()
    }
    let mut ev=snapshot::collect(&p,&t,&names,&k,"").unwrap();
    assert_eq!(ev.files,json!({"src.rs":"public"}));
    assert_eq!(ev.items.len(),2);
    assert_eq!(batches::parts(&ev.items,2),vec![vec![0,1]]);
    let keys:Vec<_>=ev.items.iter().map(|r|text(&r["fingerprint"]).to_owned()).collect();
    let tx=cache::reserve(&keys).unwrap();
    assert!(cache::reserve(&keys).is_none());
    assert!(snapshot::collect(&p,&t,&names,&k,"").is_none());
    tx.send(Some(json!([{"id":1,"verdict":"APPROVE","reason":"ok","reusable":true}]))).unwrap();
    ev.files["src.rs"]=json!("changed");
    cache::reuse(&mut ev,&k).await;
    assert!(ev.items[0]["reused"].is_null());
    ev.files["src.rs"]=json!("public");
    cache::reuse(&mut ev,&k).await;
    assert_eq!(ev.items[0]["reused"],true);
    assert!(ev.items[1]["reused"].is_null());
    assert_ne!(snapshot::basis(&p,&t,&target,"different"),k);
    assert_ne!(snapshot::basis(&p,&t,&json!({}),"head"),k);
    t["lastRun"]["runId"]=json!("later");
    assert_ne!(snapshot::basis(&p,&t,&target,"head"),k);
}

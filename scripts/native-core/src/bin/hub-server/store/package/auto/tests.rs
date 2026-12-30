use super::*;
use std::{env,fs,process::Command};

#[test]
fn install_checked_release(){
    let marker="HUB_TEST_AUTO_UPDATE_DIR";
    let Ok(dir)=env::var(marker) else{
        let root=tempfile::tempdir().unwrap();
        fs::write(root.path().join("store-fixture"),"test").unwrap();
        let ok=Command::new(env::current_exe().unwrap())
            .args(["--exact","store::package::auto::tests::install_checked_release","--nocapture"])
            .current_dir(root.path()).env(marker,root.path())
            .env("USERPROFILE",root.path()).env("HOME",root.path()).status().unwrap();
        assert!(ok.success()&&root.path().join("done").is_file());
        return
    };
    let root=env::current_dir().unwrap();
    assert_eq!(root,Path::new(&dir));
    assert_eq!(fs::read("store-fixture").unwrap(),b"test");
    assert!(!root.join("data").exists());
    let cwd=root.join("data/store-apps/package-old/files/demo-app");
    fs::create_dir_all(cwd.join("data")).unwrap();
    fs::write(cwd.join("data/note"),"original").unwrap();
    let key="demo/demo-app";
    let entry=json!({"repo":key,"key":key});
    let id=format!("gh-{}",&digest(b"demo/demo-app/demo-app")[..20]);
    let hash=github::sample().hash;
    let old=json!({"id":id,"type":"command","cwd":cwd,"name":"Demo","version":"0.9",
        "storeSource":{"key":key,"repo":key,"manifestId":"demo-app","version":"v0.9","digest":"old"}});
    fs::write("data/apps.json",json!({"apps":[old],"sources":[]}).to_string()).unwrap();
    tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap().block_on(async{
        for (policy,skip) in [("off",false),("auto",true),("auto",false)]{
            let row=json!({"policy":policy,"available":{"key":key,"digest":hash},"skip":skip.then_some(&hash)});
            fs::write("data/app-updates.json",json!({"apps":{(id.clone()):row}}).to_string()).unwrap();
            let result=activate(entry.clone(),old.clone(),json!([]),hash.clone(),github::sample()).await;
            let app=&disk::load().await.unwrap()["apps"][0];
            if policy=="off"||skip{
                assert_eq!(result.unwrap_err().0,Code::CONFLICT);
                assert_eq!(*app,old);
                continue
            }
            result.unwrap();
            assert_eq!(app["id"],id);
            assert_eq!(app["storeSource"]["digest"],hash);
            assert_eq!(fs::read(Path::new(text(&app["cwd"])).join("data/note")).unwrap(),b"original");
            let state=&disk::get("app-updates.json").await.unwrap()["apps"][&id];
            assert!(state["available"].is_null());
            assert_eq!(state["lastUpdate"]["digest"],hash);
        }
    });
    fs::write("done","ok").unwrap();
}

use super::*;
use base64::{engine::general_purpose::STANDARD, Engine};

fn asset(name: &str) -> V {
    let release = sample();
    json!({"name":name,"state":"uploaded","size":release.bytes.len(),"digest":release.hash})
}

#[test]
fn choose_uploaded_share_or_explicit_zip() {
    let default = json!({});
    let named = json!({"asset":"other.zip"});
    let mut r = json!({"assets":[asset("other.zip"),asset("Demo-Share-v1.ZIP"),
        {"name":"old-share-x.zip","state":"open"}, {"state":"uploaded","name":"note.txt"}]});
    assert_eq!(select::pick(&r,&default,"").unwrap()["name"],"Demo-Share-v1.ZIP");
    assert_eq!(select::pick(&r,&named,"").unwrap()["name"],"other.zip");
    r["assets"][0] = asset("other-share-v1.zip");
    assert!(select::pick(&r,&default,"").is_err());
    r["assets"] = json!([asset("only.zip")]);
    assert!(select::pick(&r,&named,"").is_err());
    assert!(select::pick(&r,&default,"").is_ok());
}

#[test]
fn require_size_and_all_matching_hashes() {
    let mut r = json!({"assets":[asset("demo.zip")]});
    let entry = json!({"sha256":"0".repeat(64)});
    assert!(select::pick(&r,&entry,"").is_err());
    assert!(select::pick(&r,&V::Null,"different").is_err());
    for size in [0, LIMIT+1] {
        r["assets"][0]["size"] = json!(size);
        assert!(select::pick(&r,&V::Null,"").is_err());
    }
    r["assets"][0]["size"] = json!(LIMIT);
    r["assets"][0]["digest"] = json!("sha256:bad");
    assert!(select::pick(&r,&V::Null,"").is_err());
    let mut bytes = sample().bytes;
    bytes[0] ^= 1;
    assert!(select::verify(&asset("demo.zip"),bytes,String::new()).is_err());
}

#[test]
fn verify_zip_and_reject_parent_entry() {
    let root = tempfile::tempdir().unwrap();
    let target = root.path().join("files");
    std::fs::create_dir(&target).unwrap();
    let pkg = sample();
    let ok = select::verify(&asset("demo.zip"),pkg.bytes,pkg.version).unwrap();
    let cwd = unpack(&target,ok.bytes).unwrap();
    let app = disk::parse(&disk::read(&cwd.join("app.json"),1024).unwrap()).unwrap();
    assert_eq!(app["id"],"demo-app");
    let unsafe_zip = STANDARD.decode("UEsDBBQAAAAAAAAAIQBuA8/yBgAAAAYAAAAJAAAALi4vZXNjYXBldW5zYWZlUEsBAhQAFAAAAAAAAAAhAG4Dz/IGAAAABgAAAAkAAAAAAAAAAAAAAAAAAAAAAC4uL2VzY2FwZVBLBQYAAAAAAQABADcAAAAtAAAAAAA=").unwrap();
    assert!(unpack(&target, unsafe_zip).is_err());
    assert!(!root.path().join("escape").exists());
}

use super::*;

#[test]
fn save_failure_restores_old_plugin(){
    let base=tempfile::tempdir().unwrap();
    let old=base.path().join("one");
    let new=base.path().join("two");
    let tmp=tempfile::tempdir_in(base.path()).unwrap();
    let candidate=tmp.path().join("candidate");
    for dir in [&candidate,&old]{
        fs::create_dir(dir).unwrap();
        fs::write(dir.join(".store-app"),"app").unwrap();
    }
    fs::write(old.join("user-data"),b"before").unwrap();
    let failed=transaction::swap(tmp,Some(old.clone()),Some(new.clone()),"app",||{
        assert!(!old.exists()&&new.is_dir());
        Err(unavailable())
    });
    assert!(failed.is_err());
    assert!(!new.exists());
    assert_eq!(fs::read(old.join("user-data")).unwrap(),b"before");
}

use super::*;
use std::fs;
#[test]
fn package_lookup_requires_matching_manifest_locks_and_no_local_modules(){
    let tmp=tempfile::tempdir().unwrap();
    let a=tmp.path().join("original");
    let b=tmp.path().join("isolated");
    for root in [&a,&b]{
        fs::create_dir_all(root.join("hub/tests")).unwrap();
        fs::write(root.join("hub/package.json"),"{}").unwrap();
    }
    let src=a.join("hub/node_modules");
    let test="hub/tests/module.test.cjs";
    assert!(detect(&b,&a,test).is_none());
    fs::create_dir(&src).unwrap();
    let modules=detect(&b,&a,test).unwrap();
    assert_eq!(modules.path,src);
    fs::write(b.join("hub/package-lock.json"),"lock").unwrap();
    assert!(detect(&b,&a,test).is_none());
    fs::write(a.join("hub/package-lock.json"),"lock").unwrap();
    assert_ne!(detect(&b,&a,test).unwrap().key,modules.key);
    fs::write(b.join("hub/package.json"),"v2").unwrap();
    assert!(detect(&b,&a,test).is_none());
    fs::write(b.join("hub/package.json"),"{}").unwrap();
    fs::create_dir(b.join("hub/node_modules")).unwrap();
    assert!(detect(&b,&a,test).is_none());
    assert!(detect(&a,&a,test).is_none());
}

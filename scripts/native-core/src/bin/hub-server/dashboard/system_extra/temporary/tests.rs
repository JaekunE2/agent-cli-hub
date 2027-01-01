use super::*;

#[test]
fn cleanup_requires_unchanged_generated_cache_and_confirmation() {
    let tmp = tempfile::tempdir().unwrap();
    let base = tmp.path();
    let rel = "dist/build-0123456789abcdef0123456789abcdef";
    let root = base.join(rel);
    fs::create_dir_all(&root).unwrap();
    let file = root.join("old.tmp");
    let old = SystemTime::now() - Duration::from_secs(10*86400);
    fs::write(&file,b"old").unwrap();
    assert!(fingerprint(base,rel).is_none());
    // Backdate the directory via the same fixture as the UI test where supported.
    #[cfg(windows)]
    use std::os::windows::fs::OpenOptionsExt;
    let backdate = |p: &Path| {
        #[cfg(windows)]
        let file = fs::OpenOptions::new().access_mode(0x100).custom_flags(0x02000000).open(p).unwrap();
        #[cfg(not(windows))]
        let file = fs::File::open(p).unwrap();
        file.set_modified(old).unwrap();
    };
    backdate(&file);
    backdate(&root);
    let digest = fingerprint(base, rel).unwrap();
    let mut body = json!({"path":rel,"fingerprint":digest});
    assert!(remove(base,&body).is_none());
    body["confirm"] = json!(true);
    fs::write(&file,b"new").unwrap();
    backdate(&file);
    assert!(remove(base,&body).is_none());
    assert!(file.exists());
    for invalid in ["../scratch-0123456789abcdef0123456789abcdef","dist/build-old","dist/native-target"] {
        assert!(resolve(base,invalid).is_none());
    }
    for name in ["user.tmp.lock","auth.tmp",".token","config.tmp","data.txt"] {
        let sensitive = root.join(name);
        fs::write(&sensitive,b"example").unwrap();
        backdate(&sensitive);
        backdate(&root);
        assert!(fingerprint(base,rel).is_none());
        fs::remove_file(sensitive).unwrap();
    }
    backdate(&root);
    body["fingerprint"] = json!(fingerprint(base,rel).unwrap());
    assert_eq!(remove(base,&body).unwrap()["removedFiles"],1);
    assert!(!root.exists());
}

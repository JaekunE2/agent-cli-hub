use super::*;

#[test]
fn learned_stale_manifest(){
    let tmp=tempfile::tempdir().unwrap();
    let p=target("codex",Some(tmp.path())).unwrap();
    let root=tmp.path().join("vault");
    fs::create_dir_all(root.join("skills")).unwrap();
    let path=root.join("manifest.json");
    let (file,m)=object(&path).unwrap();
    let newer=json!({"autoLoad":false});
    file.save(&newer).unwrap();
    assert!(store::commit(&root,&p,N,BODY,file,&m).is_err());
    assert_eq!(object(path).unwrap().1,newer);
    assert!(p.dirs[0].join(N).symlink_metadata().is_err());
    assert!(!root.join("skills").join(N).exists());
}

#[test]
fn learned_late_slot_conflict(){
    let tmp=tempfile::tempdir().unwrap();
    let mut p=target("codex",Some(tmp.path())).unwrap();
    let other=tmp.path().join("other");
    let conflict=other.join(N).join("SKILL.md");
    fs::create_dir_all(other.join(N)).unwrap();
    fs::write(&conflict,"user").unwrap();
    p.dirs.push(other);
    let root=tmp.path().join("vault");
    fs::create_dir_all(root.join("skills")).unwrap();
    let path=root.join("manifest.json");
    let (file,m)=object(&path).unwrap();
    assert!(store::commit(&root,&p,N,BODY,file,&m).is_err());
    assert_eq!(fs::read_to_string(conflict).unwrap(),"user");
    assert!(!path.exists());
    assert!(p.dirs[0].join(N).symlink_metadata().is_err());
    assert!(!root.join("skills").join(N).exists());
}

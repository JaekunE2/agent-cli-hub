use super::*;

#[test]
fn learned_vault_binding_never_creates_on_read_or_switch(){
    let temp=tempfile::tempdir().unwrap();
    let root=temp.path().join("vault");
    let p=target("codex",Some(temp.path())).unwrap();
    assert!(Vault::read(root.clone(),false).is_err());
    let binding=Vault::read(root.clone(),true).unwrap().binding;
    assert_eq!(binding.len(),64);
    assert!(binding.bytes().all(|c|c.is_ascii_hexdigit()&&!c.is_ascii_uppercase()));
    assert!(!root.exists());
    assert!(!p.dirs[0].exists());
    let other=temp.path().join("different");
    fs::create_dir(&other).unwrap();
    let selected=Vault::read(other.clone(),false).unwrap();
    assert_ne!(binding,selected.binding);
    assert!(selected.install(&p,N,BODY,row(),&binding).is_err());
    assert_eq!(fs::read_dir(&other).unwrap().count(),0);
    assert!(!p.dirs[0].exists());
    fs::create_dir(&root).unwrap();
    assert_eq!(Vault::read(root.clone(),false).unwrap().binding,binding);
    let path=root.join("manifest.json");
    for data in [json!({"autoLoad":false}),json!({"skills":[]}),json!({"autoLoad":"yes"})]{
        object(&path).unwrap().0.save(&data).unwrap();
        assert!(Vault::read(root.clone(),false).is_err());
    }
}

#[test]
fn learned_active_requires_original_access_and_link(){
    let tmp=tempfile::tempdir().unwrap();
    let root=tmp.path().join("vault");
    let p=target("codex",Some(tmp.path())).unwrap();
    assert!(request(&root,&p).unwrap());
    let path=root.join("manifest.json");
    let original=object(&path).unwrap().1;
    for (key,value) in [("learnedProject",json!("b".repeat(64))),("targets",json!(["claude"])),
        ("requiredMcps",json!(["other"]))]{
        let mut edited=original.clone();
        edited["skills"][N][key]=value;
        object(&path).unwrap().0.save(&edited).unwrap();
        assert!(!active(&root,&p));
        assert!(request(&root,&p).is_err());
        assert_eq!(object(&path).unwrap().1,edited);
    }
    object(&path).unwrap().0.save(&original).unwrap();
    assert!(active(&root,&p));
    let doc=root.join("skills").join(N).join("SKILL.md");
    let saved=doc.metadata().unwrap().permissions();
    let mut locked=saved.clone();
    locked.set_readonly(true);
    fs::set_permissions(&doc,locked).unwrap();
    assert!(!active(&root,&p));
    assert!(request(&root,&p).is_err());
    fs::set_permissions(&doc,saved).unwrap();
    assert!(active(&root,&p));
    let link=p.dirs[0].join(N);
    #[cfg(windows)] fs::remove_dir(&link).unwrap();
    #[cfg(unix)] fs::remove_file(&link).unwrap();
    assert!(!active(&root,&p));
    assert!(request(&root,&p).is_err());
    assert!(link.symlink_metadata().is_err());
    assert_eq!(object(path).unwrap().1,original);
}

use super::*;
#[test]
#[ignore="requires the local Claude skill-creator validator and PyYAML"]
fn installed_creator(){
    assert!(creator::ready());
    let home=source();
    let src=snapshot::get(&home.path().join("group/demo"),false).unwrap();
    for (text,expected) in [("---\nname: demo\ndescription: Validate a simple demo skill.\n---\n# Demo","passed"),("bad","failed")]{
        let mut report=local::run(Path::new("demo"),&src,Some(text),&V::Null).unwrap();
        creator::apply(&src,Some(text),&mut report).unwrap();
        assert_eq!(report["checks"].as_array().unwrap().last().unwrap()["status"],expected);
    }
}
fn source()->tempfile::TempDir{
    let home=tempfile::TempDir::new().unwrap();
    let dir=home.path().join("group/demo");
    fs::create_dir_all(dir.join("refs")).unwrap();
    fs::create_dir(dir.join(".venv")).unwrap();
    fs::write(dir.join(".venv/skip"),"skip").unwrap();
    fs::write(dir.join("SKILL.md"),"original").unwrap();
    fs::write(dir.join("refs/example.md"),"reference").unwrap();
    home
}
#[test]
fn offline_evaluation_recovers(){
    let root=source();
    let id=Path::new("group/demo");
    let v=snapshot::get(&root.path().join(id),false).unwrap();
    let check=|raw:&str|execute(id,&v,Some("draft"),true,Command::new("test-only-never-spawn"),|cmd|{
        let cwd=cmd.get_current_dir().unwrap();
        let args:Vec<_>=cmd.get_args().map(|s|s.to_string_lossy().into_owned()).collect();
        assert_eq!(&args[..7],&["--offline","--python","3.13","--from","skillevaluator==1.5.0","skillevaluator","tier1"]);
        assert_eq!(&args[8..11],&["--no-llm","--checks","schema,quality,unicode,harness,security"]);
        let path=cwd.join("skills/demo");
        assert_eq!(fs::read_to_string(path.join("SKILL.md")).unwrap(),"draft");
        assert_eq!(fs::read_to_string(path.join("refs/example.md")).unwrap(),"reference");
        assert!(!path.join(".venv").exists());
        fs::write(cwd.join("skillevaluator-tier1.json"),raw).unwrap();
        Ok(())
    });
    assert!(check("invalid").is_err());
    assert_eq!(check(r#"{"overall_status":"passed","results":[]}"#).unwrap()["status"],"passed");
    assert_eq!(fs::read_to_string(root.path().join(id).join("SKILL.md")).unwrap(),"original");
}
#[test]
fn bounded_snapshot_recovers(){
    let root=source();
    let mut ids=vec![];
    let mut budget=600;
    snapshot::targets(root.path(),Path::new("group"),&mut budget,&mut ids).unwrap();
    assert_eq!(ids,vec![PathBuf::from("group/demo")]);
    let dir=root.path().join(&ids[0]);
    let before=snapshot::get(&dir,false).unwrap().hash;
    let path=dir.join("refs/example.md");
    fs::File::create(&path).unwrap().set_len(16*1024*1024+1).unwrap();
    assert!(snapshot::get(&dir,false).is_err());
    fs::write(path,"updated").unwrap();
    assert_ne!(before,snapshot::get(&dir,false).unwrap().hash);
}

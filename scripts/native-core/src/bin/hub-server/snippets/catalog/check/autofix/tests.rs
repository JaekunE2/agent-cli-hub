use super::*;

#[test]
#[ignore="requires local skill-creator and NVIDIA SkillEvaluator"]
fn installed_auto_gate(){
    let dir=tempfile::tempdir().unwrap();
    let root=dir.path();
    fs::create_dir_all(root.join("skills/demo")).unwrap();
    let md="---\nname: demo\ndescription: Use when summarizing a plain text checklist into a short action list.\n---\n# Demo\n\n## Instructions\n\n1. Read the supplied checklist.\n2. Return the incomplete steps as a numbered list.\n\n## Example\n\nInput: [ ] Review tests\n\nOutput: 1. Review tests\n\n## Limitations\n\nOnly plain text is supported. Do not modify files.\n";
    let run=|body:&str|one(root,Path::new("demo"),Some(body),true,false,"merged",&V::Null).unwrap()["check"].clone();
    let old=run(&md.replace("name: demo","name: wrong").replace("# Demo","Demo"));
    let new=run(md);
    assert!(eligible(&old,&new),"{old} -> {new}");
}

#[test]
fn only_complete_improvements(){
    let row=json!({"missing":[],"status":"passed","errors":0,"warnings":2,"score":75});
    let mut better=row.clone();
    better["score"]=json!(89);
    assert!(eligible(&row,&better));
    assert!(!eligible(&row,&row));
    assert!(!eligible(&better,&row));
    for (key,value) in [("missing",json!(["creator"])),("errors",json!(1)),("status",json!("failed")),
                        ("warnings",json!(3)),("score",V::Null)]{
        let mut bad=better.clone();
        bad[key]=value;
        assert!(!eligible(&row,&bad));
    }
}

#[test]
fn backup_and_conflict(){
    let dir=tempfile::tempdir().unwrap();
    let root=dir.path();
    let id=Path::new("group/demo");
    let path=root.join("skills/group/demo/SKILL.md");
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(&path,"original").unwrap();
    let backup=save(root,id,"original","improved").unwrap();
    assert_eq!(fs::read_to_string(root.join(backup)).unwrap(),"original");
    assert!(save(root,id,"original","stale").is_err());
    assert_eq!(fs::read_to_string(path).unwrap(),"improved");
}

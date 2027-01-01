use super::*;
const N:&str="hub-sample";
const BODY:&str="---\nname: hub-sample\ndescription: reusable steps\n---\n# Steps\n";
fn row()->V{super::row("codex",&"a".repeat(64))}
fn request(root:&Path,p:&inspect::Profile)->R<bool>{
    let v=Vault::read(root.to_owned(),true)?;
    let binding=v.binding.clone();
    v.install(p,N,BODY,row(),&binding)
}
fn active(root:&Path,p:&inspect::Profile)->bool{
    Vault::read(root.to_owned(),false).and_then(|v|v.active(p,N,BODY,&row())).unwrap_or(false)
}

#[test]
fn learned_input(){
    let hash="a".repeat(64);
    validate(N,BODY,&hash,"").unwrap();
    for (n,b,h,t) in [(N,BODY,"folder",""),(N,BODY,&*hash,"reusable"),("../sample",BODY,&*hash,"")]{
        assert!(validate(n,b,h,t).is_err());
    }
    let injected=BODY.replace("name:","tools: script\nname:");
    assert!(validate(N,&injected,&hash,"").is_err());
    let tmp=tempfile::tempdir().unwrap();
    for cli in ["agy","local"]{assert!(target(cli,Some(tmp.path())).is_err())}
    assert_eq!(target("claude",Some(tmp.path())).unwrap().dirs,[tmp.path().join("skills")]);
}

#[test]
fn learned_register_once(){
    let tmp=tempfile::tempdir().unwrap();
    let p=target("codex",Some(tmp.path())).unwrap();
    let root=tmp.path().join("vault");
    let run=||request(&root,&p);
    assert!(run().unwrap());
    assert!(!run().unwrap());
    assert!(active(&root,&p));
    let (file,mut m)=object(root.join("manifest.json")).unwrap();
    assert_eq!(m["skills"][N],row());
    let skill=p.dirs[0].join(N).join("SKILL.md");
    assert_eq!(fs::read_to_string(&skill).unwrap(),BODY);
    fs::write(&skill,"manual").unwrap();
    assert!(run().is_err());
    assert!(!active(&root,&p));
    assert_eq!(fs::read_to_string(&skill).unwrap(),"manual");
    fs::write(&skill,BODY).unwrap();
    m["skills"][N]["enabled"]=json!(false);
    file.save(&m).unwrap();
    assert!(run().is_err());
    assert!(!active(&root,&p));
    assert_eq!(object(root.join("manifest.json")).unwrap().1,m);
}

#[test]
fn learned_respects_opt_out_and_conflicts(){
    let temp=tempfile::tempdir().unwrap();
    let root=temp.path().join("vault");
    let p=target("codex",Some(temp.path())).unwrap();
    let run=||request(&root,&p);
    let path=root.join("manifest.json");
    for m in [json!({"autoLoad":false}),json!({"removedSkills":["HUB-SAMPLE"]}),json!({"skills":{(N):row()}})]{
        object(&path).unwrap().0.save(&m).unwrap();
        assert!(run().is_err());
        assert_eq!(object(&path).unwrap().1,m);
        assert!(!root.join("skills").exists());
        assert!(!p.dirs[0].exists());
    }
    object(path).unwrap().0.save(&json!({})).unwrap();
    let occupied=p.dirs[0].join(N);
    fs::create_dir_all(&occupied).unwrap();
    assert!(run().is_err());
    assert!(occupied.is_dir());
    assert!(!root.join("skills").exists());
}
mod rollback;
mod binding;

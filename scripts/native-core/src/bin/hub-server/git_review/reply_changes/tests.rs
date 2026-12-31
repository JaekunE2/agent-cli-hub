use super::*;
use std::fs;
#[test]
fn anonymous_comparison_is_scoped_and_does_not_change_index_or_refs(){
    let dir=tempfile::Builder::new().prefix("hub-reply-git-").tempdir().unwrap();
    let path=dir.path();
    let root=path.to_str().unwrap();
    let run=|args:&[&str]|git(root,args).unwrap();
    run(&["init","--quiet","--template="]);
    run(&["config","--local","core.autocrlf","false"]);
    run(&["config","--local","core.hooksPath",".git/no-hooks"]);
    let write=|name:&str,body:&str|fs::write(path.join(name),body).unwrap();
    fs::create_dir(path.join("src")).unwrap();
    write("src/file.txt","staged\n");
    run(&["add","--","src/file.txt"]);
    let refs=run(&["for-each-ref"]);
    let head=fs::read(path.join(".git/HEAD")).unwrap();
    let index=fs::read(path.join(".git/index")).unwrap();
    write("src/file.txt","before\n");
    write("src/.env","hidden value\n");
    write("outside","never disclose\n");
    let sub=path.join("src");
    let cwd=sub.to_str().unwrap();
    let old=begin(cwd).unwrap();
    let other=begin(root).unwrap();
    assert!(other.finish().is_none());
    assert!(old.finish().is_none());
    let job=begin(cwd).unwrap();
    write("src/file.txt","after\n");
    write("src/other.txt","also changed\n");
    write("src/.env","still private\n");
    write("outside","outside was touched\n");
    let (first,last)=job.finish().unwrap();
    let counts=chat::counts(cwd,&first,&last).unwrap();
    assert_eq!(counts,json!([{"path":"file.txt","hasDiff":false,"added":1,"removed":1},
        {"path":"other.txt","hasDiff":false,"added":1,"removed":0}]));
    assert_eq!(chat::counts(cwd,&last,&last),None);
    let pair=compare(cwd,&first,&last,"").unwrap();
    assert_eq!(pair["files"],json!(["file.txt","other.txt"]));
    let patch=text(&pair["diff"]);
    assert!(patch.contains("-before")&&patch.contains("+after")&&patch.contains("+also changed"));
    assert!(!patch.contains("private")&&!patch.contains("outside")&&!patch.contains("staged"));
    assert!(compare(root,&first,&last,"").is_none());
    assert_eq!(compare(cwd,&last,&last,"").unwrap()["files"],json!([]));
    assert_eq!(fs::read(path.join(".git/index")).unwrap(),index);
    assert_eq!(fs::read(path.join(".git/HEAD")).unwrap(),head);
    assert_eq!(run(&["for-each-ref"]),refs);
    assert!(fs::read_dir(path.join(".git")).unwrap().all(|p|!p.unwrap().file_name().to_string_lossy().starts_with("index.")));
}

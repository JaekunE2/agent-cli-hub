use super::*;
fn fixture()->(tempfile::TempDir,PathBuf,PathBuf){
    let dir=tempfile::tempdir().unwrap();
    let src=dir.path().join("src");
    let dst=dir.path().join("dst");
    for d in [&src,&dst]{fs::create_dir(d).unwrap()}
    (dir,src,dst)
}

#[test]
fn js_sort_and_digest(){
    let (_base,src,dst)=fixture();
    fs::create_dir(src.join("01")).unwrap();
    fs::create_dir(src.join("dist")).unwrap();
    for file in ["01/test","한글","😀","\u{e000}","dist/output",".Env.local"]{
        fs::write(src.join(file),file).unwrap();
    }
    assert_eq!(stage(&src,&dst).unwrap(),"sha256:8f7ba8ff3b54cf0c51ce4fb1b95fc890054b1a81e6fb99d2bf335816b67c98db");
    assert_eq!(fs::read_to_string(dst.join("01/test")).unwrap(),"01/test");
    assert!(!dst.join("dist").exists()&&!dst.join(".Env.local").exists());
    assert!(stage(&src,&dst).is_err());
}

#[test]
fn reject_aliases_and_overlap(){
    let (_base,src,dst)=fixture();
    let inside=src.join("nested");
    fs::create_dir(&inside).unwrap();
    assert!(stage(&src,&inside).is_err());
    assert!(stage(&inside,&src).is_err());
    assert!(preserve(&src,&dst,vec!["../sibling".into()]).is_err());
    let file=src.join("hard-link");
    fs::write(&file,"test").unwrap();
    fs::hard_link(&file,src.join("alias")).unwrap();
    assert!(stage(&src,&dst).is_err());
}

#[test]
fn old_data_overrides_only_staged_defaults(){
    let (_base,src,dst)=fixture();
    for root in [&src,&dst]{fs::create_dir_all(root.join("data/out")).unwrap()}
    let row="data/out/row.json";
    fs::write(src.join(row),"old").unwrap();
    fs::write(dst.join(row),"default").unwrap();
    let snapshot=preserve(&src,&dst,vec!["data".into(),"data/out".into(),"missing".into()]).unwrap();
    snapshot.verify().unwrap();
    assert_eq!(fs::read_to_string(src.join(row)).unwrap(),"old");
    assert_eq!(fs::read_to_string(dst.join(row)).unwrap(),"old");
}

#[test]
fn edits_during_setup_block_commit(){
    let (_base,src,dst)=fixture();
    fs::create_dir(src.join("data")).unwrap();
    let old=src.join("data/state");
    fs::write(&old,"old").unwrap();
    let snapshot=preserve(&src,&dst,vec!["data".into(),"reports".into()]).unwrap();
    fs::write(src.join("unrelated"),"ignored").unwrap();
    snapshot.verify().unwrap();
    fs::create_dir(src.join("reports")).unwrap();
    assert_eq!(snapshot.verify().unwrap_err().0,Code::CONFLICT);
    fs::remove_dir(src.join("reports")).unwrap();
    fs::write(&old,"new data").unwrap();
    assert_eq!(snapshot.verify().unwrap_err().0,Code::CONFLICT);
    assert_eq!(fs::read_to_string(&old).unwrap(),"new data");
    assert_eq!(fs::read_to_string(dst.join("data/state")).unwrap(),"old");
    fs::remove_file(old).unwrap();
    assert_eq!(snapshot.verify().unwrap_err().0,Code::CONFLICT);
}

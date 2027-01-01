use super::*;

#[test]
fn long_history_keeps_create_and_revision_guards(){
    let base=tempfile::tempdir().unwrap();
    let dir=base.path().join("위".repeat(85)).join("경".repeat(85));
    fs::create_dir_all(&dir).unwrap();
    // Exercise normal drive paths even if the temporary root already uses a prefix.
    #[cfg(windows)]
    let dir=PathBuf::from(dir.to_string_lossy().trim_start_matches(r"\\?\"));
    let path=dir.join(format!("1700000000000-{}.md","a".repeat(64)));
    create(&path,b"old").unwrap();
    assert_eq!(create(&path,b"duplicate").unwrap_err(),"같은 이름의 문서가 있습니다.");
    assert_eq!(edit(&path,b"stale",b"bad").unwrap_err(),REFRESH);
    assert_eq!(read(&path,16).unwrap().unwrap(),b"old");
    edit(&path,b"new",b"old").unwrap();
    assert_eq!(read(&path,16).unwrap().unwrap(),b"new");
    atomic(&path,b"last").unwrap();
    assert_eq!(fs::read(&path).unwrap(),b"last");
    assert_eq!(fs::read_dir(dir).unwrap().count(),1);
}

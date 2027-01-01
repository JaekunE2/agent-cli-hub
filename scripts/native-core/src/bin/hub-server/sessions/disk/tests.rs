use super::*;
use std::os::windows::fs::OpenOptionsExt;

#[test]
fn project_update_survives_a_brief_reader_lock(){
    let dir=tempfile::tempdir().unwrap();
    let path=dir.path().join("projects.json");
    fs::write(&path,"{}").unwrap();
    let update=File::open(&path).unwrap();
    let read=fs::OpenOptions::new().read(true).share_mode(1).open(&path).unwrap();
    let value=json!({"projects":[{"revision":2}]});
    // Release a real Windows handle at a retry boundary, independent of thread scheduling.
    let mut lock=Some(read);
    let mut delays=Vec::new();
    update.save_with_retry(&value,|wait|{
        delays.push(wait.as_millis());
        if delays.len()==3{drop(lock.take())}
    }).unwrap();
    assert_eq!(delays,[4,12,24]);
    assert_eq!(File::open(&path).unwrap().read().unwrap(),Some(value));
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(),1);
}

#[test]
fn updated_file_is_not_replaced_on_retry(){
    let dir=tempfile::tempdir().unwrap();
    let path=dir.path().join("projects.json");
    fs::write(&path,"{}").unwrap();
    let update=File::open(&path).unwrap();
    let mut lock=Some(fs::OpenOptions::new().write(true).share_mode(3).open(&path).unwrap());
    let mut delays=Vec::new();
    let result=update.save_with_retry(&json!({"write":1}),|wait|{
        delays.push(wait.as_millis());
        if delays.len()==2{
            let mut writer=lock.take().unwrap();
            writer.write_all(br#"{"revision":4}"#).unwrap();
            writer.sync_all().unwrap();
        }
    });
    assert_eq!(delays,[4,12]);
    assert_eq!(result,Err(CONFLICT));
    assert_eq!(fs::read_to_string(path).unwrap(),r#"{"revision":4}"#);
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(),1);
}

#[test]
fn persistent_lock_and_stale_commit_preserve_original(){
    let dir=tempfile::tempdir().unwrap();
    let path=dir.path().join("projects.json");
    fs::write(&path,"{}").unwrap();
    let update=File::open(&path).unwrap();
    let read=fs::OpenOptions::new().read(true).share_mode(1).open(&path).unwrap();
    assert_eq!(update.save(&json!({"write":1})),Err(IO));
    assert_eq!(fs::read(&path).unwrap(),b"{}");
    drop(read);
    fs::write(&path,r#"{"revision":3}"#).unwrap();
    assert_eq!(update.save(&json!({"write":2})),Err(CONFLICT));
    assert_eq!(fs::read_to_string(path).unwrap(),r#"{"revision":3}"#);
    assert_eq!(fs::read_dir(dir.path()).unwrap().count(),1);
}

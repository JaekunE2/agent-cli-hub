use super::*;
#[test]
fn safe_relative_paths_and_control_chars(){
    assert!(name("runs/실험 1/model.bin"));
    for path in ["/etc","x/../other","out/.","x\\share","z:device","file. ","CON.txt","out/LPT1","x/.env.local","id_rsa","x/.git/index"]{
        assert!(!name(path),"{path}")
    }
    assert!(valid_id("g12-bf15"));
    assert!(valid_id("g12-0123456789ab"));
    assert!(!valid_id("g12-../../a"))
}
#[test]
fn synthetic_upload_fetch_and_no_overwrite(){
    let root=tempfile::tempdir().unwrap();
    let src=root.path().join("input");
    let dest=root.path().join("result");
    fs::create_dir_all(src.join("out")).unwrap();
    fs::create_dir(&dest).unwrap();
    fs::write(src.join("out/sample.txt"),"fixture").unwrap();
    fs::write(src.join(".env"),"skip").unwrap();
    let plan=json!({"sources":[{"path":src,"prefix":""}]});
    let archive=||pack(&plan).unwrap().unwrap();
    assert!(fetch::unpack(&dest,archive(),&[json!("other")]).is_err());
    fetch::unpack(&dest,archive(),&[json!("out")]).unwrap();
    assert!(!dest.join(".env").exists());
    let path=dest.join("out/sample.txt");
    assert_eq!(fs::read_to_string(&path).unwrap(),"fixture");
    fs::write(&path,"existing").unwrap();
    assert!(fetch::unpack(&dest,archive(),&[json!("out")]).is_err());
    assert_eq!(fs::read_to_string(path).unwrap(),"existing")
}
#[test]
fn command_uses_mapped_environment_and_preserves_source(){
    let root=tempfile::tempdir().unwrap();
    let server=json!({"ssh":"fixture.invalid","envs":{"ai":"/srv/envs/ai"}});
    let ticket=json!({"id":"g1-1234","gpuIndex":0});
    let b=json!({"env":"ai","sync":root.path(),"cwd":root.path(),"fetch":"out",
         "command":["python.exe","train.py","--mode","a b"]});
    let (p,cmd)=plan(&server,&ticket,&b).unwrap();
    assert_eq!(p["server"],"fixture.invalid:22");
    assert_eq!(cmd["cmd"][0],"/srv/envs/ai/bin/python");
    assert_eq!(cmd["cmd"][3],"a b");
    assert_eq!(b["command"][0],"python.exe");
    let mut clean=b.clone();clean["fresh"]=true.into();
    let (fresh,_)=plan(&server,&ticket,&clean).unwrap();
    assert!(fresh["fresh"]==true&&text(&fresh["workdir"]).ends_with("/ccd-sync/g1-1234"));
    clean["remote-dir"]="/external".into();
    assert!(plan(&server,&ticket,&clean).is_err());
}
#[test]
fn mirror_preserves_drives_and_rejects_traversal(){
    assert_eq!(storage::remote("/mnt/data",r"d:\repo\train").unwrap(),"/mnt/data/D/repo/train");
    assert!(storage::remote("/mnt/data",r"D:\repo\..\secret").is_err());
    assert!(storage::remote("/mnt/data",r"\\host\share").is_err());
    assert!(storage::remote("/mnt/data",r"d:\repo\.ssh\id_rsa").is_err());
}

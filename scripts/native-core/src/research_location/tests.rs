use super::*;
use serde_json::json;
fn write(dir:&Path,file:&str,value:V){
    fs::create_dir_all(dir).unwrap();
    fs::write(dir.join(file),value.to_string()).unwrap();
}
#[test]
fn lookup_order_and_overrides(){
    let d=tempfile::tempdir().unwrap();
    let root=d.path();
    let hub=root.join("hub");
    let standard=root.join("research-harness");
    let custom=root.join("기존 자료");
    write(&custom,"config.json",json!({"projects_root":"./논문"}));
    assert_eq!(select(&hub,None),Some(standard.clone()));
    let shipped=hub.join("plugins/research");
    let local=hub.join("local/plugins/research");
    let mut m=json!({"apiVersion":2,"provides":{"researchHarness":"${ROOT}"}});
    write(&shipped,"plugin.json",m.clone());
    write(&shipped,"settings.json",json!({"ROOT":custom}));
    assert_eq!(select(&hub,None),Some(standard.clone()));
    m["apiVersion"]=json!(1);
    m["requires"]=json!({"ccd":">9999.0"});
    write(&shipped,"plugin.json",m.clone());
    assert_eq!(select(&hub,None),Some(standard.clone()));
    m["requires"]=json!({"ccd":">=0"});
    write(&shipped,"plugin.json",m.clone());
    assert_eq!(select(&hub,None),Some(custom.clone()));
    write(&local,"plugin.json",m);
    assert_eq!(select(&hub,None),Some(standard));
    write(&local,"settings.json",json!({"ROOT":custom}));
    assert_eq!(select(&hub,None),Some(custom.clone()));
    write(&hub,"config.json",json!({"researchHarness":"../cfg"}));
    assert_eq!(select(&hub,None),Some(root.join("cfg")));
    assert_eq!(select(&hub,Some(custom.clone())),Some(custom.clone()));
    assert_eq!(config(&custom).unwrap()["projects_root"],"./논문");
    fs::write(custom.join("config.json"),"[").unwrap();
    assert!(config(&custom).is_err());
}
#[cfg(windows)]
#[test]
fn reject_ambiguous_paths(){
    for s in [r"\root",r"\\server\share",r"C:papers","paper:stream",r"C:\a\b:private","//host/s"]{
        assert!(join(Path::new(r"C:\hub"),Path::new(s)).is_none(),"{s}");
    }
}

use super::*;
#[test]
fn baseline_is_path_aware_and_hides_sensitive_or_external_files(){
    let task=json!({"writePaths":["src/lib","foo/bar.rs"]});
    let base=json!({"prefix":"project/"});
    let check=|s:&str|changes::alert(&task,&base,&[s.to_owned()]);
    assert!(check("project/src/lib/ok.rs").is_null());
    assert!(changes::covers(&task,"foo",true));
    assert!(!changes::covers(&task,"foo",false));
    assert_eq!(check("project/src/libx/other.rs")["file"],"src/libx/other.rs");
    for path in ["external/src/lib/file.rs","project/src/lib/.env","project/src/lib/../other.rs",
        "project/src/lib/a.pem","project/src/lib/.git/objects"]{
        assert_eq!(check(path),json!({}))
    }
    assert!(changes::alert(&json!({"writePaths":[]}),&base,&["project/a".into()]).is_object())
}

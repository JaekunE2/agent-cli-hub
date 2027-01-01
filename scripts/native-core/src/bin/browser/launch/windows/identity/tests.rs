use super::*;

#[test]
fn relaunch_requires_original_arguments(){
    let exe=r"C:\Program Files\Browser\chrome.exe";
    let expected=vec!["--headless".to_owned(),"--remote-debugging-port=0".to_owned(),
        r"--user-data-dir=D:\허브 테스트\hub-browser-own".to_owned(),"about:blank".to_owned()];
    let line=format!(r#""{exe}" --headless --remote-debugging-port=0 --user-data-dir="D:\허브 테스트\hub-browser-own" --do-not-de-elevate about:blank"#);
    let accepts=|path:&str,raw:&str|exact(&json!({"ExecutablePath":path,"CommandLine":raw}),exe,expected.clone());
    assert!(accepts(exe,&line));
    assert!(!accepts("other.exe",&line));
    for (old,new) in [
        ("hub-browser-own","hub-browser-other"),("--headless","--type=renderer"),
        ("about:blank","about:settings"),("--do-not-de-elevate",""),
        ("--remote-debugging-port=0","--remote-debugging-port=9222"),
        ("about:blank","about:blank --user-data-dir=other")
    ]{
        assert!(!accepts(exe,&line.replace(old,new)));
    }
}

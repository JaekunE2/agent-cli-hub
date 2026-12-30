use super::*;
#[test]
fn local_metadata_does_not_replace_core_or_leak_configuration(){
    let items=builtin();
    let make=|id:&str,cmd:&str|json!({"id":id,"commandNames":[cmd],"private":"private-name",
        "capabilities":{"modelFlag":true},"execute":"secret"});
    let added=local::parse(&make("demo-cli","demo.cmd"),&items).unwrap();
    assert_eq!(added["capabilities"]["modelFlag"],true);
    assert_eq!(added["capabilities"]["fork"],false);
    assert!(added.get("execute").is_none()&&added.get("private").is_none());
    for bad in [make("codex","other"),make("new","CODEX.EXE"),make("new","../bad")]{
        assert!(local::parse(&bad,&items).is_none());
    }
}
#[test]
fn command_wrappers_match_the_selected_executable(){
    assert_eq!(command(r"C:\bin\Codex.exe",&[]),"codex.exe");
    assert_eq!(command("cmd.exe",&[json!("/d"),json!("/c"),json!(r"C:\bin\claude.cmd")]),"claude.cmd");
    assert_eq!(command("wsl.exe",&[json!("-e"),json!("codex")]),"codex");
    assert_ne!(command("cmd.exe",&[json!("/c"),json!("echo"),json!("codex")]),"codex");
}


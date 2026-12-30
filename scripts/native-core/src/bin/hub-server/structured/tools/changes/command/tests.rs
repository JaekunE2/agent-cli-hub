use super::*;
#[test]
fn only_discrete_host_arguments(){
    let spec=schema();
    for cmd in ["../app","..\\tool.exe","app.cmd","powershell.exe","cmd.exe","Codex.exe","taskkill.exe"]{
        assert!(trusted::resolve(cmd).is_none(),"{cmd}")
    }
    assert!(safe("x;literal value"));
    for s in ["x\ny","x\u{202e}","x\u{2068}","x\u{0000}"]{assert!(!safe(s))}
    for b in [json!({"script":"echo no"}),json!({"command":"node","approved":true}),
        json!({"command":"node","args":[1]}),json!({"command":"node","args":vec!["";31]})]{
        assert!(tool_args::prepare("run_command",b,&spec).is_err())
    }
}

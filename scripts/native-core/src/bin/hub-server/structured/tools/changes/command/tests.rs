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

#[test]
fn recheck_command_window_after_preparation(){
    let job=runtime::detached(json!({"agent":"local"}),false,true).unwrap();
    let (shutdown,stop)=watch::channel(false);
    let now=std::time::Instant::now();
    let later=now+Duration::from_secs(60);
    assert_eq!(approved(&job,&stop,later),Ok(()));
    assert_eq!(approved(&job,&stop,now),Err(approval::EXPIRED));
    shutdown.send_replace(true);
    assert_eq!(approved(&job,&stop,later),Err(CONFLICT));
    shutdown.send_replace(false);
    job.stop().unwrap();
    assert_eq!(approved(&job,&stop,later),Err(CONFLICT));
}

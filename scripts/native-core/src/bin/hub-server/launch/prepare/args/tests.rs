use super::*;

#[test]
fn resume_tracks_only_explicit_auto_approval(){
    for kind in ["agy","claude","codex"]{
        for enabled in [true,false]{
            let mut m=json!({"agent":kind});
            let args=cli(&json!({"kind":kind,"skipPermissions":enabled}),&mut "session".to_owned(),&mut m).unwrap();
            let row=crate::term::display(&json!({}),&m);
            assert_eq!(row["skipPermissions"]==true,enabled);
            assert_eq!(args.to_string().contains("--dangerously-"),enabled);
            assert!(args.to_string().contains("session"));
        }
    }
}
#[test]
fn model_effort_and_resume_are_bound_to_the_cli(){
    let args=|name:&str,model:&str,effort:&str|{
        let mut s="session".to_string();
        cli(&json!({"kind":name,"model":model,"effort":effort}),&mut s,&mut json!({})).unwrap()
    };
    assert_eq!(args("claude","opus","high"),json!(["--resume","session","--model","opus","--effort","high"]));
    assert_eq!(args("codex","gpt-5","high"),json!(["-m","gpt-5","-c","model_reasoning_effort=\"high\"","resume","session"]));
    assert_eq!(args("agy","gemini-3.1-pro-high",""),json!(["--model","gemini-3.1-pro","--effort","high","--conversation","session"]));
    for (m,e) in [("--exec",""),("ok","x high"),("bad|cmd","high")]{
        assert!(cli(&json!({"kind":"codex","model":m,"effort":e}),&mut String::new(),&mut json!({})).is_err())
    }
}

#[test]
fn fast_codex_uses_explicit_model_and_effort(){
    let mut meta=json!({});
    let input=json!({"kind":"codex","model":"fixture-model","effort":"persistent","serviceTier":"fast"});
    let args=cli(&input,&mut String::new(),&mut meta).unwrap();
    assert_eq!(args,json!(["-m","fixture-model","-c","model_reasoning_effort=\"persistent\"","-c","service_tier=\"fast\""]));
    assert_eq!(meta["serviceTier"],"fast");
    assert!(super::super::validate(&json!({"kind":"claude","serviceTier":"fast"}),false).is_err());
}
#[test]
fn standard_tier_overrides_fast_parent_and_survives_wake(){
    let mut meta=json!({"agent":"codex"});
    let mut req=json!({"kind":"codex","serviceTier":"default"});
    crate::term::keep_fast(&json!({"agent":"codex","serviceTier":"fast"}),&mut req);
    let args=cli(&req,&mut String::new(),&mut meta).unwrap();
    assert_eq!(args,json!(["-c","service_tier=\"default\""]));
    let mut wake=json!({"kind":"codex"});
    crate::term::keep_fast(&meta,&mut wake);
    assert_eq!(wake,req);
    assert!(super::super::validate(&json!({"kind":"codex","serviceTier":"bogus"}),false).is_err());
}
#[test]
fn parse_ubuntu_distro_handles_utf16_bom_and_priority(){
    let utf16=|s:&str|->Vec<u8>{
        let mut out=Vec::new();
        for u in s.encode_utf16(){out.extend_from_slice(&u.to_le_bytes())}
        out
    };
    assert_eq!(parse_ubuntu_distro(&utf16("\u{feff}docker-desktop\r\nUbuntu-22.04\r\nUbuntu\r\n")),Some("Ubuntu".into()));
    assert_eq!(parse_ubuntu_distro(b"docker-desktop\nUbuntu-24.04\n"),Some("Ubuntu-24.04".into()));
    assert_eq!(parse_ubuntu_distro(b"Ubuntu-Preview\ndocker-desktop\n"),None);
    assert_eq!(parse_ubuntu_distro(&utf16("\u{feff}  \r\n")),None);
    assert_eq!(parse_ubuntu_distro(b""),None);
}
#[test]
fn resolve_gitbash_from_path_layout(){
    let dir=tempfile::tempdir().unwrap();
    let cmd=dir.path().join("cmd");
    let bin=dir.path().join("bin");
    std::fs::create_dir_all(&cmd).unwrap();
    std::fs::create_dir_all(&bin).unwrap();
    let git=cmd.join(if cfg!(windows){"git.exe"}else{"git"});
    let bash=bin.join(if cfg!(windows){"bash.exe"}else{"bash"});
    std::fs::write(&git,b"").unwrap();
    std::fs::write(&bash,b"").unwrap();
    let missing=dir.path().join("missing-bash.exe");
    let path_env=std::env::join_paths([&cmd]).unwrap();
    assert_eq!(resolve_gitbash(&[&missing],Some(&path_env)),Some(bash));
    assert_eq!(resolve_gitbash(&[&missing],None),None);
}
#[test]
fn shell_rejects_unknown_kind(){
    assert!(shell("unknown-shell").is_err());
}

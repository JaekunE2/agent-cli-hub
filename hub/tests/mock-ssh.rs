// Offline stand-in for the Windows SSH client used only in a disposable Hub profile.
use std::{env,fs,path::PathBuf,process::exit,thread,time::Duration};
fn main(){
    let root=PathBuf::from(env::var_os("USERPROFILE").unwrap());
    assert!(root.file_name().unwrap().to_string_lossy().starts_with("hub-phase-"));
    let args=env::args().collect::<Vec<_>>();
    let host=&args[args.len()-2];
    let script=args.last().unwrap();
    assert!(args.iter().any(|s|s=="StrictHostKeyChecking=yes"));
    if host=="qa@denied.invalid"{
        eprintln!("Permission denied (publickey) HIDDEN-FIXTURE-MARK");
        exit(255)
    }
    if host=="qa@sftp.invalid"||host=="qa@sftp-err.invalid"{
        let msg="This service allows sftp connections only. HIDDEN-FIXTURE-MARK";
        if host=="qa@sftp.invalid"{println!("{msg}")}else{eprintln!("{msg}")}
        exit(1)
    }
    assert_eq!(host,"qa@work.invalid");
    if script.contains("BIN_%s"){
        println!("OS=Linux\nBIN_codex=/usr/bin/codex\nHOME=/home/qa");
    }else if script.contains("__HUB_PWD__"){
        if script.contains("work folder"){
            println!("__HUB_PWD__=/home/qa/work folder");
        }else{
            println!("__HUB_PWD__=/home/qa\n__HUB_DIR__=work folder\n__HUB_DIR__={}", "x".repeat(210));
        }
    }else{
        assert!(args.iter().any(|s|s=="-tt"));
        assert!(script.contains("cd -- '/home/qa/work folder' && exec codex"));
        fs::write(root.join("mock-session"),"started").unwrap();
        println!("Mock CLI ready");
        thread::sleep(Duration::from_secs(3));
    }
}

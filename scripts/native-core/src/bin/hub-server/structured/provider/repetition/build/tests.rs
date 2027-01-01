use super::*;

fn call(i:usize)->V {
    let args=json!({"command":"cargo","args":["+stable","build",i.to_string()]});
    json!({"name":"execute_command","arguments":args.to_string()})
}

#[test]
fn build_errors_count_once_per_run_and_share_the_existing_budget(){
    let mut n=Nudges::new(now());
    let mut alerts=vec![];
    for i in 1..=9 {
        let line=format!("/private/{i}/a.ts({i},1): error TS2322: bad type private-token");
        let v=json!({"ok":false,"exitCode":2,"stderr":format!("{line}\nerror: could not compile test"),
            "stdout":format!("{line}\nerror TS2307: Cannot find module test")});
        if let Some(note)=n.observe(&call(i),&v.to_string(),"private-token"){
            assert!(!note.contains("private") && note.contains("failure-mender"));
            alerts.push(i);
        }
    }
    assert_eq!(alerts,[3,5,8]);
    let m=n.metrics();
    assert_eq!(m["failureGroups"],2);
    assert_eq!(m["reminders"],3);
    assert!(n.failures.clusters().iter().all(|c| c.count==9 && c.sample_label.is_empty() && c.key.len()==64));
    assert!(!m.to_string().contains("private"));
}

#[test]
fn build_only_classifies_failed_build_commands(){
    for (line,kind) in [
        ("error[E0308]: mismatched types","compiler"),
        ("LINK : fatal error LNK1104: cannot open file","link"),
        ("src/file.c:2: undefined reference to main","link"),
        ("error: failed to select a version for x","dependency"),
        ("CMake Error at CMakeLists.txt:1","configuration"),
        ("MSBUILD : error MSB1001: unknown switch","configuration"),
    ]{assert_eq!(diagnostic::parse(line).unwrap().0,kind)}
    assert!(diagnostic::parse("0 Error(s)").is_none());
    assert!(!command(&json!({"command":"cargo","args":["run","--","build"]})));
    assert!(causes(&call(1),&json!({"ok":false}),"","").is_none());
    assert!(causes(&call(1),&json!({"ok":true,"exitCode":0}),"","").is_none());
}

#[test]
fn build_group_limits_allow_recurrences(){
    let mut n=Nudges::new(now());
    for (step,i) in [1,2,3,4,5,6,7,8,9,1].into_iter().enumerate(){
        let errors=(0..12).map(|j|format!("error TS{i}{j}: bad type")).collect::<Vec<_>>().join("\n");
        let v=json!({"ok":false,"exitCode":1,"stdout":errors});
        n.observe(&call(i),&v.to_string(),"");
        assert_eq!(n.failures.len(),(8*(step+1)).min(64));
    }
    let m=n.metrics();
    assert_eq!(m["clusters"].as_array().unwrap().len(),8);
    assert!(m["clusters"].as_array().unwrap().iter().all(|v|v["count"]==2));
}

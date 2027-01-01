use super::*;
use risk::{classify_command_risk,RiskLevel};

pub(super) fn check(exe:&Path,args:&[&str])->Result<&'static str>{
    let name=exe.file_stem().and_then(|n|n.to_str()).ok_or(INVALID)?.to_ascii_lowercase();
    if matches!(name.as_str(),"node"|"nodejs"|"python"|"python3"|"perl"|"ruby"|"deno"|"bun")
        &&args.iter().any(|v|matches!(*v,"-c"|"-e"|"--eval"|"eval"|"-p"|"--print")||
            v.starts_with("--eval=")||v.starts_with("--print=")){
        return Err((Code::FORBIDDEN,"인라인 스크립트는 실행할 수 없습니다. 파일과 인자를 분리하세요."))
    }
    // Quote metacharacters only for the audit. The process still receives discrete argv.
    let mut line=name;
    for arg in args{
        line.push(' ');
        if arg.contains(['|',';','&','"','\'']){line.push_str(&json!(arg).to_string())}
        else{line.push_str(arg)}
    }
    let verdict=classify_command_risk(&line);
    match verdict.level{
        RiskLevel::Block=>Err((Code::FORBIDDEN,verdict.reason)),
        RiskLevel::Confirm=>Ok(verdict.reason),
        RiskLevel::Safe=>Ok("실행 파일과 인자를 확인하세요."),
    }
}

#[test]
fn audit_preserves_argv_and_normalizes_exe_names(){
    assert!(check(Path::new("DISKPART.exe"),&[]).is_err());
    assert!(check(Path::new("curl.exe"),&["--data","@.env"]).is_err());
    assert!(check(Path::new("node.exe"),&["-e","test"]).is_err());
    assert!(check(Path::new("git.exe"),&["push","--force"]).unwrap().contains("Git"));
    assert!(check(Path::new("findstr.exe"),&["literal ; diskpart | dir"]).is_ok());
}

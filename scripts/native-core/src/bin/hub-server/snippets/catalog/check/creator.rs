use super::*;
use std::process::{Command,Stdio};
const UNAVAILABLE:Fail=(Code::SERVICE_UNAVAILABLE,"Claude skill-creator 검사 스크립트와 Python·PyYAML 설치를 확인하세요.");
fn setup()->Option<(Command,Vec<u8>)>{
    let script=PathBuf::from(std::env::var_os("USERPROFILE")?).join(
        ".claude/plugins/marketplaces/claude-plugins-official/plugins/skill-creator/skills/skill-creator/scripts/quick_validate.py");
    let bytes=files::read(&script,32768).ok()??;
    // Only run the reviewed validator, never a script from the skill being inspected.
    if crate::hex(&Sha256::digest(&bytes))!="67cf5703402013936c8fb75ad6a1afecd8841d45cc5e606b634eb05825fde365"{return None}
    let mut cmd=Command::new(env::find_exe("python")?);
    cmd.env_clear().args(["-I","-X","utf8"]).stdin(Stdio::null()).stderr(Stdio::null()).stdout(Stdio::null());
    for key in ["SystemRoot","TEMP","TMP","WINDIR","LOCALAPPDATA","USERPROFILE"]{
        if let Some(v)=std::env::var_os(key){cmd.env(key,v);}
    }
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    Some((cmd,bytes))
}
pub(super) fn ready()->bool{
    setup().is_some_and(|(mut cmd,_)|cmd.args(["-c","import yaml"]).status().is_ok_and(|s|s.success()))
}
pub(super) fn apply(v:&snapshot::Snapshot,draft:Option<&str>,out:&mut V)->R<()>{
    let (mut cmd,bytes)=setup().ok_or(UNAVAILABLE)?;
    let dir=tempfile::tempdir().map_err(|_|IO)?;
    let md=draft.map(str::as_bytes).or_else(||v.files.iter().find(|(p,_)|p==Path::new("SKILL.md"))
        .and_then(|(_,d)|d.as_deref())).ok_or(MISS)?;
    fs::write(dir.path().join("SKILL.md"),md).map_err(|_|IO)?;
    fs::write(dir.path().join("validate.py"),bytes).map_err(|_|IO)?;
    let result=cmd.current_dir(dir.path()).args(["validate.py","."]).stdout(Stdio::piped()).output().map_err(|_|UNAVAILABLE)?;
    if !matches!(result.status.code(),Some(0|1))||result.stdout.is_empty(){return Err(UNAVAILABLE)}
    let ok=result.status.success();
    out["engine"]=json!("creator");
    out["checks"].as_array_mut().ok_or(IO)?.push(json!({"name":"Claude skill-creator","status":if ok{"passed"}else{"failed"}}));
    if !ok{
        out["status"]=json!("failed");
        out["errors"]=json!(out["errors"].as_u64().unwrap_or(0)+1);
        out["score"]=json!((out["score"].as_i64().unwrap_or(0)-25).max(0));
        let hint=String::from_utf8_lossy(&result.stdout).lines().next().unwrap_or("").split(':').next().unwrap_or("").chars().take(100).collect::<String>();
        out["issues"].as_array_mut().ok_or(IO)?.push(json!({"level":"high","rule":"skill_creator","hint":hint}));
    }
    Ok(())
}

use super::*;
use std::{io::{Read,Seek,SeekFrom},process::{Command,Stdio},time::{Duration,Instant}};

const UVX_MISSING:Fail=(Code::SERVICE_UNAVAILABLE,"uvx를 찾을 수 없습니다. (uvx_missing) — npm --prefix hub run skill:setup 또는 로컬 정적 규칙을 사용하세요.");
const NOT_CACHED:Fail=(Code::SERVICE_UNAVAILABLE,"skillevaluator==1.5.0 오프라인 캐시가 없습니다. (skillevaluator_not_cached) — npm --prefix hub run skill:setup을 실행하세요.");
const TIMEOUT:Fail=(Code::SERVICE_UNAVAILABLE,"SkillEvaluator 실행 시간이 초과되었습니다. (timeout)");
const EVAL_FAILED:Fail=(Code::SERVICE_UNAVAILABLE,"SkillEvaluator 실행에 실패했습니다. (eval_failed)");

fn executable()->R<PathBuf>{
    env::find_uvx().ok_or(UVX_MISSING)
}
fn classify_stderr(raw:&str)->Fail{
    let low=crate::redaction::clean(raw,"").to_ascii_lowercase();
    if low.contains("offline")||low.contains("not found in cache")||low.contains("no solution")||
        low.contains("failed to fetch")||low.contains("network")||low.contains("download")||
        low.contains("skillevaluator")&&low.contains("not found")||low.contains("missing"){
        NOT_CACHED
    }else{
        EVAL_FAILED
    }
}
pub fn run(id:&Path,v:&snapshot::Snapshot,draft:Option<&str>,security:bool)->R<V>{
    execute(id,v,draft,security,Command::new(executable()?),launch)
}
fn execute(id:&Path,v:&snapshot::Snapshot,draft:Option<&str>,security:bool,mut cmd:Command,
           invoke:impl FnOnce(&mut Command)->R<()>)->R<V>{
    let dir=tempfile::Builder::new().prefix("hub-skill-").tempdir().map_err(|_|IO)?;
    let dst=dir.path().join("skills").join(id.file_name().ok_or(BAD)?);
    fs::create_dir_all(&dst).map_err(|_|IO)?;
    for (rel,data) in &v.files{
        let f=dst.join(rel);
        if let Some(bytes)=data{fs::write(f,bytes)}else{fs::create_dir(f)}.map_err(|_|IO)?;
    }
    if let Some(content)=draft{fs::write(dst.join("SKILL.md"),content).map_err(|_|IO)?}
    if !dst.join("SKILL.md").is_file(){return Err(MISS)}
    let checks=if security{"schema,quality,unicode,harness,security"}else{"schema,quality,unicode,harness"};
    cmd.current_dir(dir.path()).env_clear().env("UV_OFFLINE","1").env("PYTHONUTF8","1")
        .stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null())
        .args(["--offline","--python","3.13","--from","skillevaluator==1.5.0","skillevaluator","tier1"])
        .arg(&dst).args(["--no-llm","--checks",checks,"-r","json","-o"]).arg(dir.path());
    for key in ["PATH","HOME","USERPROFILE","TEMP","TMP","SystemRoot","LOCALAPPDATA","APPDATA","UV_CACHE_DIR","WINDIR","PATHEXT","COMSPEC"]{
        if let Some(v)=std::env::var_os(key){cmd.env(key,v);}
    }
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    invoke(&mut cmd)?;
    let path=dir.path().join("skillevaluator-tier1.json");
    let result=files::read(&path,2*1024*1024).map_err(|_|EVAL_FAILED)?.ok_or(EVAL_FAILED)?;
    report::parse(&serde_json::from_slice(&result).map_err(|_|EVAL_FAILED)?)
}
fn launch(cmd:&mut Command)->R<()>{
    let mut err_file=tempfile::tempfile().map_err(|_|EVAL_FAILED)?;
    let err_write=err_file.try_clone().map_err(|_|EVAL_FAILED)?;
    cmd.stderr(Stdio::from(err_write));
    let mut child=cmd.spawn().map_err(|_|UVX_MISSING)?;
    let deadline=Instant::now()+Duration::from_secs(120);
    loop{
        if let Some(status)=child.try_wait().map_err(|_|EVAL_FAILED)?{
            if !matches!(status.code(),Some(0|1)){
                let mut buf=vec![0u8;4096];
                let _=err_file.seek(SeekFrom::Start(0));
                let n=err_file.read(&mut buf).unwrap_or(0);
                let text=String::from_utf8_lossy(&buf[..n]);
                return Err(classify_stderr(&text))
            }
            break
        }
        if Instant::now()>deadline{
            let _=child.kill();
            let _=child.wait();
            return Err(TIMEOUT)
        }
        std::thread::sleep(Duration::from_millis(80));
    }
    Ok(())
}
#[cfg(test)]
mod tests;

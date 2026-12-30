use super::*;
use std::{process::{Command,Stdio},time::{Duration,Instant}};

fn executable()->R<PathBuf>{
    let paths=std::env::var_os("PATH").ok_or(OFFLINE)?;
    let exe=if cfg!(windows){"uvx.exe"}else{"uvx"};
    std::env::split_paths(&paths).filter(|p|p.is_absolute()&&files::directory(p).unwrap_or(false))
        .map(|d|d.join(exe)).find(|p|crate::history::files::plain(p).is_some_and(|m|m.is_file())).ok_or(OFFLINE)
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
    let result=files::read(&path,2*1024*1024).map_err(|_|OFFLINE)?.ok_or(OFFLINE)?;
    report::parse(&serde_json::from_slice(&result).map_err(|_|OFFLINE)?)
}
fn launch(cmd:&mut Command)->R<()>{
    let mut child=cmd.spawn().map_err(|_|OFFLINE)?;
    let deadline=Instant::now()+Duration::from_secs(120);
    loop{
        if let Some(status)=child.try_wait().map_err(|_|OFFLINE)?{
            if !matches!(status.code(),Some(0|1)){return Err(OFFLINE)}
            break
        }
        if Instant::now()>deadline{
            let _=child.kill();
            let _=child.wait();
            return Err(OFFLINE)
        }
        std::thread::sleep(Duration::from_millis(80));
    }
    Ok(())
}
#[cfg(test)]
mod tests;

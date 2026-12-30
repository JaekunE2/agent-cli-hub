use super::*;
#[derive(Debug)]
pub struct Unavailable;
impl std::fmt::Display for Unavailable{
    fn fmt(&self,f:&mut std::fmt::Formatter)->std::fmt::Result{write!(f,"Codex unavailable or empty response")}
}
impl std::error::Error for Unavailable{}
fn executable(config:&V)->PathBuf{
    let home=env::var_os("USERPROFILE").map(PathBuf::from);
    let pinned=home.map(|h|h.join(".codex/plugins/.plugin-appserver/codex.exe"));
    [config["codex"].as_str().map(PathBuf::from),env::var_os("CODEX_EXE").map(PathBuf::from),pinned]
        .into_iter().flatten().find(|p|p.is_file())
        .unwrap_or_else(||PathBuf::from(if cfg!(windows){"codex.cmd"}else{"codex"}))
}
pub fn ask(job:&Job,dir:&Path,prompt:&str,images:&[PathBuf])->Result<String,Error>{
    use std::time::{Instant,Duration};
    let cfg=&job.hub["gpt"];
    let exe=executable(cfg);
    let out=dir.join("answer.txt");
    let mut input=tempfile::tempfile()?;
    input.write_all(prompt.as_bytes())?;
    io::Seek::rewind(&mut input)?;
    let mut cmd=Command::new(&exe);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let name=exe.to_string_lossy().replace('\\',"/");
    if name.contains("plugin-appserver")||name.contains(".agent-cli-hub/tools/codex/"){cmd.arg("--no-daemon");}
    cmd.args(["exec","--skip-git-repo-check","--ephemeral","--color","never","-s","read-only","-C"])
        .arg(dir).arg("-o").arg(&out);
    if let Some(model)=cfg["model"].as_str().filter(|m|!m.is_empty()){cmd.arg("-m").arg(model);}
    for image in images{cmd.arg("-i").arg(image);}
    let mut child=cmd.arg("-").current_dir(dir).stdin(input).stdout(Stdio::null()).stderr(Stdio::null())
        .spawn().map_err(|_|Unavailable)?;
    let start=Instant::now();
    loop{
        if let Some(status)=child.try_wait()?{
            if !status.success(){return Err(Unavailable.into())}
            break
        }
        if start.elapsed()>=Duration::from_secs(7200){return Err(Unavailable.into())}
        std::thread::sleep(Duration::from_millis(200));
    }
    let answer=fs::read_to_string(out).map_err(|_|Unavailable)?.trim().to_string();
    if answer.is_empty(){return Err(Unavailable.into())}
    Ok(answer)
}

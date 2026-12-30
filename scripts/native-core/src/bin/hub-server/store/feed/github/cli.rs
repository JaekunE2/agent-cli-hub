use super::*;
use std::{env,io::Read,process::{Command,Stdio},path::PathBuf};
fn executable()->Option<PathBuf>{
    let mut candidates=Vec::new();
    if let Some(dir)=env::var_os("LOCALAPPDATA"){
        candidates.push(PathBuf::from(dir).join("Microsoft/WinGet/Links/gh.exe"))
    }
    if let Some(dir)=env::var_os("ProgramFiles"){
        candidates.push(PathBuf::from(dir).join("GitHub CLI/gh.exe"))
    }
    let name=if cfg!(windows){"gh.exe"}else{"gh"};
    if let Some(path)=env::var_os("PATH"){
        candidates.extend(env::split_paths(&path).filter(|dir|dir.is_absolute()).map(|p|p.join(name)));
    }
    candidates.into_iter().find(|p|p.file_name().is_some_and(|s|s.eq_ignore_ascii_case(name))&&
        crate::library::files::absolute(&p.to_string_lossy()).is_ok()&&p.is_file())
}
fn capture(args:&[&str],max:usize)->Option<Vec<u8>>{
    let mut cmd=Command::new(executable()?);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child=cmd.args(args).env("GH_PROMPT_DISABLED","1").env("GH_NO_UPDATE_NOTIFIER","1")
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
    let mut b=Vec::new();
    let result=child.stdout.take()?.take(max as u64+1).read_to_end(&mut b);
    if !child.wait().ok()?.success()||result.ok()?>max{return None}
    Some(b)
}
pub(super) fn read(endpoint:&str)->Option<Vec<u8>>{
    capture(&["api","--hostname","github.com",endpoint],4*1024*1024)
}
pub(crate) async fn private()->Option<String>{
    let read=spawn_blocking(||{
        let env=["CCD_GITHUB_TOKEN","GITHUB_TOKEN"].iter().find_map(|k|env::var(k).ok().filter(|s|!s.trim().is_empty()));
        let file=||{
            let dir=env::current_dir().ok()?.join("secrets");
            if !crate::library::files::directory(&dir).ok()?{return None}
            String::from_utf8(crate::library::files::read(&dir.join("github-token.txt"),8192).ok()??).ok()
        };
        let s=env.or_else(file).or_else(||String::from_utf8(capture(&["auth","token","--hostname","github.com"],8192)?).ok())?;
        let value=s.trim();
        (!value.is_empty()&&value.bytes().all(|b|b.is_ascii_graphic())).then(||value.to_owned())
    });
    tokio::time::timeout(Duration::from_secs(5),read).await.ok()?.ok()?
}

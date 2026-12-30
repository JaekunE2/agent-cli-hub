use super::*;
use std::{env,io::{Read,Seek,SeekFrom},path::Path,process::{Command,Stdio},time::{Duration,Instant}};
fn executable(root:&Path)->Option<std::path::PathBuf>{
    let name=if cfg!(windows){"node.exe"}else{"node"};
    env::split_paths(&env::var_os("PATH")?).filter(|p|p.is_absolute())
        .map(|p|p.join(name)).find(|p|p.is_file()&&!p.starts_with(root)&&
            crate::library::files::absolute(&p.to_string_lossy()).is_ok())
}
pub(super) fn run(root:&Path,path:&str,modules:Option<&dependencies::Modules>)->Option<V>{
    execute(root,path,modules,false)
}
pub(super) fn candidate(root:&Path,path:&str)->Option<V>{execute(root,path,None,true)}
fn execute(root:&Path,path:&str,modules:Option<&dependencies::Modules>,restricted:bool)->Option<V>{
    let node=executable(root)?;
    let mut log=tempfile::tempfile().ok()?;
    let mut cmd=Command::new(node);
    cmd.current_dir(root).env_clear();
    if restricted{
        cmd.arg("--permission").arg(format!("--allow-fs-read={}",root.to_str()?));
    }
    if let Some(found)=modules{cmd.env("NODE_PATH",&found.path);}
    for name in ["SystemRoot","WINDIR","TMPDIR","TEMP","TMP","LANG","PATH"]{
        if let Some(v)=env::var_os(name){cmd.env(name,v);}
    }
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let mut child=cmd.args(["--test","--test-reporter=tap","--test-isolation=none","--"])
        .arg(if restricted{Path::new(path).to_owned()}else{root.join(path)}).stdin(Stdio::null()).stderr(Stdio::null())
        .stdout(log.try_clone().ok()?).spawn().ok()?;
    let start=Instant::now();
    let exit=loop{
        if let Ok(Some(status))=child.try_wait(){break status}
        if start.elapsed()>=Duration::from_secs(60)||log.metadata().map_or(true,|m|m.len()>256*1024){
            let _=child.kill();
            let _=child.wait();
            return None
        }
        std::thread::sleep(Duration::from_millis(80));
    };
    log.seek(SeekFrom::Start(0)).ok()?;
    let mut out=String::new();
    log.take(256*1024).read_to_string(&mut out).ok()?;
    let count=|key:&str|out.lines().rev().find_map(|s|s.strip_prefix(key)?.trim().parse::<u64>().ok()).unwrap_or(0);
    let (total,ok,fail)=(count("# tests "),count("# pass "),count("# fail "));
    let status=if exit.code().is_none(){"unknown"}else if !exit.success()||fail>0{"fail"}
        else if total>0&&total==ok{"pass"}else{"unknown"};
    Some(json!({"status":status,"evidence":{"summary":format!("총 {total}개 · 통과 {ok}개 · 실패 {fail}개"),
        "failedChecks":[],"exitCode":exit.code(),"command":format!("node --test -- {path}")}}))
}

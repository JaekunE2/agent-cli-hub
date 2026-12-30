use super::*;
use std::{process::{Command,Stdio},path::Path};
const FAILED:&str="읽기 전용 Codex 실행에 실패했습니다. 로그인 및 계정 한도를 확인하세요.";
fn executable(cfg:&V)->Result<PathBuf>{
    let mut options=vec![];
    if let Some(s)=cfg["codex"].as_str(){options.push(PathBuf::from(s))}
    else{
        if let Some(p)=env::var_os("CODEX_EXE"){options.push(p.into())}
        if let Some(home)=env::var_os("USERPROFILE"){
            options.push(PathBuf::from(home).join(".codex/plugins/.plugin-appserver/codex.exe"))
        }
        let name=if cfg!(windows){"codex.exe"}else{"codex"};
        if let Some(path)=env::var_os("PATH"){
            options.extend(env::split_paths(&path).filter(|p|p.is_absolute()).map(|p|p.join(name)));
        }
    }
    for path in options{
        if path.parent().is_none_or(|d|store::directory(d).is_err())||
            !path.file_name().is_some_and(|n|n.eq_ignore_ascii_case(if cfg!(windows){"codex.exe"}else{"codex"})){continue}
        let Ok(meta)=path.symlink_metadata()else{continue};
        if meta.is_file()&&!meta.is_symlink(){return Ok(path)}
    }
    Err("Codex 실행 파일 경로를 확인하세요.".into())
}
pub(super) fn execute(cfg:&V,model:&str,home:Option<PathBuf>,dir:&Path,images:&[PathBuf],input:std::fs::File,out:&Path)->Result<String>{
    let exe=executable(cfg)?;
    let mut cmd=Command::new(&exe);
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd.current_dir(dir).env_clear();
    for k in ["SystemRoot","SystemDrive","COMSPEC","PATH","PATHEXT","TEMP","TMP","HOME","USERPROFILE","APPDATA","LOCALAPPDATA","CODEX_HOME","LANG"]{
        if let Some(v)=env::var_os(k){cmd.env(k,v);}
    }
    if let Some(path)=home{cmd.env("CODEX_HOME",path);}
    let exe_norm=exe.to_string_lossy().replace('\\',"/").to_ascii_lowercase();
    if exe_norm.contains(".plugin-appserver")||exe_norm.contains(".agent-cli-hub/tools/codex/"){cmd.arg("--no-daemon");}
    cmd.args(["exec","--skip-git-repo-check","--ephemeral","--color","never","-s","read-only","-C"]).arg(dir).arg("-o").arg(out);
    if !model.is_empty(){cmd.arg("-m").arg(model);}
    for image in images{cmd.arg("-i").arg(image);}
    let status=cmd.arg("-").stdin(input).stdout(Stdio::null()).stderr(Stdio::null()).status().map_err(|_|FAILED)?;
    if !status.success(){return Err(FAILED.into())}
    let data=store::read(out,2*1024*1024)?.ok_or(FAILED)?;
    let reply=std::str::from_utf8(&data).map_err(|_|FAILED)?.trim();
    if reply.is_empty(){return Err(FAILED.into())}
    Ok(reply.to_owned())
}

use std::process::{Command,Stdio};
use crate::library::files;
pub(crate) fn git(cwd:&str)->Option<Command>{
    let dir=files::absolute(cwd).ok()?;
    if !files::directory(&dir).ok()?{return None}
    let mut cmd=Command::new("git");
    cmd.args(["--no-optional-locks","--no-pager","-C"]).arg(dir)
        .stdin(Stdio::null()).stderr(Stdio::null());
    for (k,_) in std::env::vars_os(){
        if k.to_string_lossy().to_ascii_uppercase().starts_with("GIT_"){cmd.env_remove(k);}
    }
    cmd.env("GIT_TERMINAL_PROMPT","0").env("GIT_NO_LAZY_FETCH","1");
    #[cfg(windows)]{
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    Some(cmd)
}
pub(super) fn head(cwd:&str)->Option<String>{
    let r=git(cwd)?.args(["rev-parse","--quiet","--verify","--end-of-options","HEAD^{commit}"]).output().ok()?;
    if !r.status.success(){return None}
    let head=std::str::from_utf8(&r.stdout).ok()?.trim();
    (matches!(head.len(),40|64)&&head.bytes().all(|b|b.is_ascii_hexdigit())).then(||head.into())
}
pub(super) fn changes(cwd:&str)->Option<(usize,Vec<super::V>)>{
    use std::io::Read;
    let mut child=git(cwd)?.args(["-c","core.fsmonitor=false","status","--porcelain=v1","-z",
        "--untracked-files=normal","--ignore-submodules=all","--no-renames"]).stdout(Stdio::piped()).spawn().ok()?;
    let mut raw=Vec::new();
    let limit=8*1024*1024;
    let result=child.stdout.take()?.take(limit+1).read_to_end(&mut raw);
    if !child.wait().ok()?.success()||result.ok()? as u64>limit{return None}
    let mut out=vec![];
    let mut total=0;
    for entry in raw.split(|c|*c==0).filter(|s|!s.is_empty()){
        if entry.len()<4||entry[2]!=b' '{return None}
        total+=1;
        if total<=100{
            let status=std::str::from_utf8(&entry[..2]).ok()?.trim();
            let path=std::str::from_utf8(&entry[3..]).ok()?;
            out.push(serde_json::json!({"path":path,"status":status}));
        }
    }
    Some((total,out))
}

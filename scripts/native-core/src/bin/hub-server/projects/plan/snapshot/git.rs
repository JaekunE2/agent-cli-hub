use super::*;
use std::{fs,io::{BufRead,BufReader,Read,Write},process::Stdio};
fn safe(name:&str)->bool{
    static DEVICE:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||
        regex::Regex::new(r"(?i)^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *(?:\.|$)").unwrap());
    !name.contains(['\\',':'])&&!name.chars().any(char::is_control)&&
        name.split('/').all(|v|!v.is_empty()&&!v.ends_with(['.',' '])&&!DEVICE.is_match(v))
}
pub(super) fn write(cwd:&str,commit:&str,target:&Path)->Result<()>{
    let tree=git_command(cwd).ok_or_else(io)?.args(["ls-tree","-r","-z",commit,"--","."])
        .output().map_err(|_|io())?;
    if !tree.status.success(){return Err(io())}
    extract(cwd,&tree.stdout,target)
}
pub(in crate::projects) fn extract(cwd:&str,tree:&[u8],target:&Path)->Result<()>{
    let mut cat=git_command(cwd).ok_or_else(io)?.args(["cat-file","--batch"]).stdin(Stdio::piped())
        .stdout(Stdio::piped()).spawn().map_err(|_|io())?;
    let result=(||{
        let mut pipe=cat.stdin.take().ok_or_else(io)?;
        let mut out=BufReader::new(cat.stdout.take().ok_or_else(io)?);
        for line in tree.split(|b|*b==0).filter(|s|!s.is_empty()){
            let (head,name)=std::str::from_utf8(line).ok().and_then(|s|s.split_once('\t')).ok_or_else(io)?;
            if !head.starts_with("100")||name.split('/').any(copy::skip){continue}
            if !safe(name){return Err(invalid())}
            let sha=head.split_whitespace().nth(2).ok_or_else(io)?;
            writeln!(pipe,"{sha}").map_err(|_|io())?;
            let mut header=String::new();
            out.read_line(&mut header).map_err(|_|io())?;
            let n:u64=header.trim().strip_prefix(&format!("{sha} blob ")).and_then(|s|s.parse().ok()).ok_or_else(io)?;
            let dst=target.join(name);
            let dir=dst.parent().ok_or_else(io)?;
            fs::create_dir_all(dir).map_err(|_|io())?;
            if !files::directory(dir).map_err(|_|io())?{return Err(io())}
            let mut dest=fs::File::create_new(dst).map_err(|_|io())?;
            let mut last=[0u8];
            if std::io::copy(&mut out.by_ref().take(n),&mut dest).ok()!=Some(n)||
                out.read_exact(&mut last).is_err()||last!=[b'\n']{return Err(io())}
        }
        Ok(())
    })();
    if !cat.wait().is_ok_and(|v|v.success()){return Err(io())}
    result
}

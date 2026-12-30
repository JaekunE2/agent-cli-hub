use super::*;
use std::{io::{Read,Write},process::Stdio};
pub(super) fn ls(cwd:&str,head:&str)->Option<Vec<String>>{
    let mut child=git_command(cwd)?.args(["--no-replace-objects","ls-tree","-r","-z","--name-only",head,"--","."])
        .stdout(Stdio::piped()).spawn().ok()?;
    let mut data=vec![];
    let read=child.stdout.take()?.take(2097153).read_to_end(&mut data);
    if !child.wait().is_ok_and(|s|s.success())||read.is_err()||data.len()>2097152{return None}
    Some(data.split(|c|*c==0).filter_map(|s|std::str::from_utf8(s).ok())
        .filter(|s|focus::source(s)).map(str::to_owned).collect())
}
// The goal never appears in the process list. Only committed paths are returned.
pub(super) fn hits(cwd:&str,head:&str,words:&[String],paths:&[String])->Option<HashSet<String>>{
    if words.is_empty()||paths.is_empty(){return None}
    let mut cmd=git_command(cwd)?;
    cmd.args(["--no-replace-objects","--literal-pathspecs","grep","--no-textconv","--threads=1",
        "-ilzIF","-f","-",head,"--"]);
    let mut used=0;
    for s in paths.iter().take(500){
        used+=s.len()+4;
        if used>7000{break}
        cmd.arg(s);
    }
    let mut child=cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().ok()?;
    let sent=child.stdin.take()?.write_all(words.join("\n").as_bytes());
    let out=child.wait_with_output().ok()?;
    if sent.is_err()||!out.status.success(){return None}
    let raw=std::str::from_utf8(&out.stdout).ok()?;
    Some(raw.split_terminator('\0').filter_map(|row|row.strip_prefix(head)?.strip_prefix(':'))
        .map(str::to_owned).collect())
}

use super::*;
use std::{io::Read,process::Stdio};
const LIMIT:u64=8*1024*1024;
pub(super) fn git(dir:&str,args:&[&str])->Result<String>{
    with_code(dir,args,0)
}
pub(super) fn with_code(dir:&str,args:&[&str],also:i32)->Result<String>{
    indexed(dir,args,also,None)
}
pub(super) fn indexed(dir:&str,args:&[&str],also:i32,index:Option<&Path>)->Result<String>{
    let mut command=crate::projects::git_command(dir).ok_or(INVALID)?;
    if args.first()==Some(&"status"){command.env("GIT_OPTIONAL_LOCKS","0");}
    if let Some(p)=index{command.env("GIT_INDEX_FILE",p);}
    // Stash has no user pathspec. A global literal flag breaks its internal cleanup of untracked files.
    if args.first()!=Some(&"stash"){command.arg("--literal-pathspecs");}
    let mut child=command.args(["--no-replace-objects","-c","core.fsmonitor=false",
        "-c","color.ui=false","-c","log.showSignature=false","-c","core.quotePath=false"])
        .env("LC_ALL","C").env("GCM_INTERACTIVE","Never").args(args).stdout(Stdio::piped()).spawn().map_err(|_|FAILED)?;
    let mut bytes=Vec::new();
    let read=child.stdout.take().ok_or(FAILED)?.take(LIMIT+1).read_to_end(&mut bytes);
    let code=child.wait().map_err(|_|FAILED)?;
    if bytes.len() as u64>LIMIT{return Err((StatusCode::PAYLOAD_TOO_LARGE,"변경 내역이 너무 큽니다. 범위를 좁혀 주세요."))}
    if read.is_err()||!code.success()&&code.code()!=Some(also){return Err(FAILED)}
    String::from_utf8(bytes).map_err(|_|(StatusCode::UNPROCESSABLE_ENTITY,"UTF-8로 읽을 수 없는 Git 데이터입니다."))
}
pub(super) fn directory(path:&str)->Result<String>{
    let dir=files::absolute(path).map_err(|_|INVALID)?;
    if !files::directory(&dir).unwrap_or(false){return Err(INVALID)}
    Ok(dir.to_str().ok_or(INVALID)?.to_owned())
}
pub(super) fn root(dir:&str)->Result<String>{
    let top=git(dir,&["rev-parse","--show-toplevel"])?;
    directory(top.trim_end_matches(['\r','\n']))
}
pub(super) fn oid(s:&str)->bool{
    matches!(s.len(),40|64)&&s.bytes().all(|c|c.is_ascii_hexdigit()&&!c.is_ascii_uppercase())
}
pub(super) fn valid_file(s:&str)->bool{
    !s.is_empty()&&s.len()<=4096&&!s.contains(['\\',':','\0'])&&s.split('/').all(|c|
        !matches!(c,""|"."|"..")&&!c.eq_ignore_ascii_case(".git")&&!c.eq_ignore_ascii_case(".hub-worktrees"))
}

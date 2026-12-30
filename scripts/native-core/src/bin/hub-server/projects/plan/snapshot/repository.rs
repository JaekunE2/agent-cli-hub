use super::*;
mod dirty;
pub(super) use dirty::changed;
pub(in crate::projects::plan) use dirty::task_id;
pub(super) fn sha(value:&str)->Result<&str>{
    if matches!(value.len(),40|64)&&value.bytes().all(|b|b.is_ascii_hexdigit()){Ok(value)}
    else{Err(invalid())}
}
pub(in crate::projects::plan) fn data(cwd:&str,args:&[&str])->Result<String>{
    use std::{io::Read,process::Stdio};
    let mut cmd=git_command(cwd).ok_or_else(io)?;
    let mut child=cmd.args(["-c","core.fsmonitor=false"]).args(args)
        .stdout(Stdio::piped()).spawn().map_err(|_|io())?;
    let mut out=String::new();
    let n=child.stdout.take().ok_or_else(io)?.take(8388609).read_to_string(&mut out);
    if !child.wait().is_ok_and(|s|s.success())||n.map_or(true,|n|n>8388608){return Err(io())}
    Ok(out)
}
pub(in crate::projects::plan) fn includes(cwd:&str,base:&str,head:&str)->Result<bool>{
    let v=git_command(cwd).ok_or_else(io)?.args(["merge-base","--is-ancestor",sha(base)?,sha(head)?])
        .status().map_err(|_|io())?;
    match v.code(){Some(0)=>Ok(true),Some(1)=>Ok(false),_=>Err(io())}
}
pub(super) fn summary(p:&V,v:&V)->Result<V>{
    let cwd=text(&p["cwd"]);
    let base=sha(text(&v["baseCommit"]))?;
    let done=text(&v["completedCommit"]);
    let head=if done.is_empty(){crate::projects::git::head(cwd).ok_or_else(io)?}else{sha(done)?.to_owned()};
    let diff=data(cwd,&["diff","--no-ext-diff","--no-textconv","--name-status","--no-renames","-z",base,&head,"--"])?;
    let mut all=diff.split_terminator('\0');
    let mut list=vec![];
    let mut count=0;
    while let Some(status)=all.next(){
        let name=all.next().ok_or_else(io)?;
        if count<100{list.push(json!({"status":status,"path":name}))}
        count+=1;
    }
    let dirty=done.is_empty()&&changed(p,&head)?;
    if done.is_empty()&&crate::projects::git::head(cwd).as_deref()!=Some(head.as_str()){return Err(stale())}
    Ok(json!({"base":base,"head":head,"baseIncluded":includes(cwd,base,&head)?,"dirty":dirty,"files":list,"total":count}))
}

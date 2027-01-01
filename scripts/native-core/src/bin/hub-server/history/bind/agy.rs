use super::*;
use std::path::{Path,PathBuf};
use crate::library::files as local;
mod log;
mod proof;

pub(super) fn root(p:&V)->Option<PathBuf>{
    if p["goal"]==true||p["pid"].as_u64()?==0||p["generation"].as_u64().is_none(){return None}
    if let Some(id)=p["account"].as_str(){
        if !crate::store::accounts::candidates().ok()?.iter().any(|v|v["id"]==id&&v["agent"]=="agy"){return None}
    }
    let home=std::env::var("USERPROFILE").or_else(|_|std::env::var("HOME")).ok()?;
    Some(local::absolute(&home).ok()?.join(".gemini"))
}
fn same(actual:&str,expected:&str)->Option<()>{
    let a=local::absolute(actual).ok()?;
    let b=local::absolute(expected).ok()?;
    if !local::directory(&a).ok()?||!local::directory(&b).ok()?{return None}
    let a=a.canonicalize().ok()?;
    let b=b.canonicalize().ok()?;
    if cfg!(windows){a.to_str()?.eq_ignore_ascii_case(b.to_str()?).then_some(())}
    else{(a==b).then_some(())}
}
pub(super) fn check(root:&Path,p:&V)->Option<Source>{
    let cli=root.join("antigravity-cli");
    if !local::directory(&cli).ok()?{return None}
    let id=log::find(&cli.join("cli.log"),p)?;
    let logs=cli.join("brain").join(&id).join(".system_generated/logs");
    if !local::directory(&logs).ok()?{return None}
    let path=["transcript_full.jsonl","transcript.jsonl"].into_iter()
        .map(|name|logs.join(name)).find(|file|files::plain(file).is_some_and(|m|m.is_file()))?;
    let mtime=files::plain(&path)?.modified().ok()?;
    let src=Source{agent:"agy",id,path,root:root.to_owned(),mtime};
    proof::matches(&src,p)?;
    crate::history::agy::cli(&src.id)?;
    let info=catalog::preview(&src)?;
    if info.auto||info.ide_only{return None}
    same(&info.cwd,p["cwd"].as_str()?)?;
    let rule=policy::read()?;
    if rule.hidden.contains(&src.id)||rule.owners.contains_key(&src.id)||policy::archived()?.contains(&src.id){return None}
    Some(src)
}

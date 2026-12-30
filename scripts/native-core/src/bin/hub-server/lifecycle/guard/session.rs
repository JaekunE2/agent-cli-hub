use super::*;
use crate::{history::{catalog,policy,files},library::files as local};

// AGY's CLI record and the saved PTY folder are authoritative. Do not use @-mentions.
pub(in crate::lifecycle) fn saved(t:&V)->Option<()>{
    let sid=text(&t["sessionId"]);
    if !files::valid(sid)||policy::read()?.hidden.contains(sid){return None}
    let cwd=local::absolute(text(&t["cwd"])).ok()?;
    if !local::directory(&cwd).ok()?{return None}
    if t["agent"]=="agy"{return crate::history::agy::cli(sid)}
    let src=catalog::current(sid)?;
    if src.agent!=t["agent"]||!matches!(src.agent,"codex"|"claude"){return None}
    let info=catalog::preview(&src)?;
    (!info.auto&&info.cwd==text(&t["cwd"])).then_some(())
}

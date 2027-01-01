use super::*;
use crate::schedule::storage::digest;

pub(crate) fn enabled()->bool{
    cfg().is_ok_and(|c|matches!(&c["source"]["type"],V::Null)||c["source"]["type"]=="local")
        &&paths::local().is_ok()&&paths::dir("transcripts").is_ok()
}

pub(crate) struct Transcript{
    pub file:String,pub revision:String,pub body:String
}
pub(crate) enum Selector<'a>{Name(&'a str),Digest(&'a str)}

// Only an explicitly linked leaf inside a configured local transcript day.
// Caller names must not be copied to the link file or sent in search results.
pub(crate) fn read(date:&str,which:Selector<'_>)->Option<Transcript>{
    if !enabled()||chrono::NaiveDate::parse_from_str(date,"%Y-%m-%d").ok()?.to_string()!=date{return None}
    let day=paths::dir("transcripts").ok()?.join(paths::date(date).ok()?);
    if !paths::exists(&day).ok()?{return None}
    let key=match which{
        Selector::Name(s)=>digest(paths::leaf(s).ok()?.as_bytes()),
        Selector::Digest(s)=>s.to_owned()
    };
    let name=std::fs::read_dir(&day).ok()?.take(8192).filter_map(|e|e.ok()?.file_name().into_string().ok())
        .find(|n|n.ends_with(".txt")&&digest(n.as_bytes())==key)?;
    let path=day.join(paths::leaf(&name).ok()?);
    let stamp=||{
        let m=crate::history::files::plain(&path)?;
        Some((m.len(),m.modified().ok()?,m.created().ok()))
    };
    let before=stamp()?;
    let body=paths::body(&path,4*1024*1024).ok()??;
    if body.trim().is_empty()||body.contains('\0')||before!=stamp()?||!paths::exists(&day).ok()?{return None}
    let revision=digest(format!("{path:?}\n{before:?}\n{}",digest(body.as_bytes())).as_bytes());
    Some(Transcript{file:key,revision,body})
}

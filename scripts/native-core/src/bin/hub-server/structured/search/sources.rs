use super::*;
use std::fs;

pub fn collect(policy:&policy::Policy,archived:&HashSet<String>,f:&Filter)->Result<Vec<Source>> {
    let visible=|id:&str|(f.session.is_empty()||f.session==id)&&!policy.hidden.contains(id)&&!archived.contains(id);
    let mut result=vec![];
    let selected=|s:&Source|visible(&s.id)&&(f.agent.is_empty()||s.agent==f.agent);
    if f.session.is_empty(){
        result.extend(catalog::list(false).ok_or(IO)?.files.iter().filter(|s|selected(s)).cloned());
    }else if let Some(s)=catalog::current(&f.session).filter(selected){result.push(s)}
    let dir=Path::new("data/structured-chat");
    if (f.session.is_empty()||f.session.starts_with("chat-")) &&
        crate::settings::check(Path::new("data"),true).map_err(|_|IO)? &&
        crate::settings::check(dir,true).map_err(|_|IO)? {
        for e in fs::read_dir(dir).map_err(|_|IO)?.flatten(){
            let path=e.path();
            let Some(id)=path.file_name().and_then(|s|s.to_str()).and_then(|s|s.strip_suffix(".json"))
                .filter(|s|s.strip_prefix("chat-").is_some_and(files::valid)&&visible(s))else{continue};
            let Some(mtime)=files::plain(&path).filter(|m|m.is_file()).and_then(|m|m.modified().ok())else{continue};
            result.push(Source{id:id.into(),agent:"structured",path,root:Path::new("data").into(),mtime});
        }
    }
    result.sort_by_key(|s|std::cmp::Reverse(s.mtime));
    Ok(result)
}

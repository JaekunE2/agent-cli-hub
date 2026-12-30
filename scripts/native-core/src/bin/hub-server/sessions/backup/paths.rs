use super::*;
pub(super) struct Name<'a>{pub agent:&'a str,pub id:&'a str,pub digest:&'a str}
pub(super) fn parse(name:&str)->Option<Name<'_>>{
    let (agent,file)=name.split_once('-')?;
    let tail=file.strip_suffix(if agent=="local"{".json.gz"}else{".jsonl.gz"})?;
    let (id,digest)=tail.rsplit_once('-')?;
    let valid=if agent=="local"{crate::structured::valid_id(id)}
        else{matches!(agent,"codex"|"claude"|"agy")&&files::valid(id)};
    if !valid||
        digest.len()!=64||!digest.bytes().all(|c|c.is_ascii_hexdigit()){return None}
    Some(Name{agent,id,digest})
}
pub(super) fn open(path:&Path)->Result<fs::File>{
    let m=files::plain(path).filter(|m|m.is_file()).ok_or(ERROR)?;
    crate::archive::file::checked(path,m.len()).ok_or(ERROR)
}
pub(super) fn list(dir:&Path)->Result<V>{
    let mut entries=vec![];
    for file in fs::read_dir(dir).map_err(|_|ERROR)?{
        let entry=file.map_err(|_|ERROR)?;
        let Ok(name)=entry.file_name().into_string()else{continue};
        let Some(parts)=parse(&name)else{continue};
        let Ok(file)=open(&entry.path())else{continue};
        let meta=file.metadata().map_err(|_|ERROR)?;
        let mtime=meta.modified().map_err(|_|ERROR)?
            .duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as u64;
        entries.push(json!({"name":name,"id":parts.id,"agent":parts.agent,"mtime":mtime,"bytes":meta.len()}));
    }
    entries.sort_by_key(|v|std::cmp::Reverse(v["mtime"].as_u64()));
    Ok(V::Array(entries))
}

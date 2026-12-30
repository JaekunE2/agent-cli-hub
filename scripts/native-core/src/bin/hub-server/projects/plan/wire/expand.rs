use super::*;
pub(crate) fn expand_chat(text:&str)->Option<String>{
    let raw=text.trim().strip_prefix(START)?.strip_suffix(END)?;
    if raw.contains(['"','\r','\n']){return None}
    let mut name=raw.replace('\\',"/");
    if let Some(rest)=name.strip_prefix("/mnt/"){
        let (drive,tail)=rest.split_once('/')?;
        if drive.len()!=1||!drive.as_bytes()[0].is_ascii_alphabetic(){return None}
        name=format!("{drive}:/{tail}");
    }
    let key=name.rsplit('/').next()?.strip_suffix(".md")?;
    if key.len()!=64||!key.bytes().all(|c|c.is_ascii_hexdigit()){return None}
    let root=folder()?;
    let path=root.join(format!("{key}.md"));
    let want=path.to_str()?.replace('\\',"/");
    if !name.eq_ignore_ascii_case(&want)||!files::directory(&root).ok()?{return None}
    let data=files::read(&path,1048576).ok()??;
    if crate::schedule::storage::digest(&data)!=key{return None}
    String::from_utf8(data).ok()
}

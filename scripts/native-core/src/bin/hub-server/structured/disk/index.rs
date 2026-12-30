use super::*;
use std::{fs,time::SystemTime};
type Stamp = (SystemTime,SystemTime,u64);
static INDEX: LazyLock<Mutex<HashMap<String,(Stamp,V)>>> = LazyLock::new(Mutex::default);

// Only parse changed chats. The index holds summaries, never transcripts.
pub fn list(q: &Params) -> Result<V> {
    let mut index = INDEX.lock().map_err(|_| IO)?;
    let hidden = crate::history::policy::read().ok_or(IO)?.hidden;
    let archived=crate::history::policy::archived().ok_or(IO)?;
    let mut found = std::collections::HashSet::new();
    if crate::settings::check(Path::new("data"),true).map_err(|_| IO)? &&
        crate::settings::check(Path::new(DIR),true).map_err(|_| IO)? {
        for row in fs::read_dir(DIR).map_err(|_| IO)? {
            let row = row.map_err(|_| IO)?;
            let name = row.file_name();
            let Some(id) = name.to_str().and_then(|s|s.strip_suffix(".json")).filter(|s|NAME.is_match(s)) else {continue};
            if hidden.contains(id)||archived.contains(id){continue}
            let Ok(m) = row.path().symlink_metadata() else {continue};
            if !m.is_file() || m.file_type().is_symlink() { continue }
            let stamp = (m.modified().map_err(|_| IO)?,m.created().unwrap_or(SystemTime::UNIX_EPOCH),m.len());
            if index.get(id).is_none_or(|item| item.0 != stamp) {
                let Ok((_,doc)) = load(id) else { continue };
                index.insert(id.to_owned(),(stamp,summary(&doc,true)));
            }
            found.insert(id.to_owned());
        }
    }
    index.retain(|id,_| found.contains(id));
    let mut chats = vec![];
    for (id,(_,entry)) in index.iter() {
        if q.get("agent").is_some_and(|s| !s.is_empty() && text(&entry["agent"]) != s) ||
            q.get("group").is_some_and(|s| text(&entry["group"]) != s) { continue }
        let mut c = entry.clone();
        if matches!(text(&c["status"]),"working"|"waiting"|"stopping") && runtime::active(id)?.is_none() {
            c["status"] = json!("uncertain");
        }
        chats.push(c);
    }
    chats.sort_by_key(|v| std::cmp::Reverse(num(&v["updatedAt"])));
    let accounts = if q.get("agent").is_some_and(|s| s == "local") {
        let id = q.get("server").map_or("default",String::as_str);
        registry::servers()?.iter().find(|s|s["id"] == id).map(|s|rows(&s["models"]).iter()
            .map(|m|json!({"id":m,"label":m})).collect::<Vec<_>>()).unwrap_or_default()
    } else { vec![] };
    Ok(json!({"chats":chats,"accounts":accounts}))
}

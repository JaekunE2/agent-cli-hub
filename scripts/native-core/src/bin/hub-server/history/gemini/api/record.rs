use super::*;

fn load(id: &str,closed:bool) -> Result<(File,V)> {
    if !valid(id) || policy::read().ok_or(IO)?.hidden.contains(id) ||
        policy::archived().ok_or(IO)?.contains(id) {return Err(MISSING)}
    let path = Path::new(DIR).join(format!("{id}.json"));
    if !files::plain(&path).is_some_and(|m|m.is_file() && m.len()<=LIMIT) {return Err(MISSING)}
    let db = File::open(path)?;
    let doc = db.read()?.ok_or(MISSING)?;
    if doc["id"]!=id || !doc["contents"].as_array().is_some_and(|v|v.len()<=50000) ||
        (!closed && !doc["cli"].is_null() && doc["cli"]!=false) {return Err(MISSING)}
    Ok((db,doc))
}

pub fn load_doc(id:&str)->Result<(File,V)>{load(id,false)}
pub fn moved(id:&str)->Result<V>{
    let (_,mut doc)=load(id,true)?;
    let cli=doc["cli"].take();
    if !cli["termId"].is_string() || !cli["startedAt"].is_u64() ||
        !matches!(text(&cli["agent"]),"codex"|"claude"|"agy"){return Err(MISSING)}
    let mut v=view_doc(&doc)?;
    v["cli"]=cli;
    Ok(v)
}

pub fn view_doc(doc: &V) -> Result<V> {
    let rules = policy::read().ok_or(IO)?;
    let mut out = view::detail(&Params::new(),false,true,doc,&rules).ok_or(MISSING)?;
    out["account"] = doc["account"].clone();
    out["readOnly"] = json!(false);
    for (i,m) in rows(&doc["contents"]).iter().enumerate() {
        if let Some(origin) = m["origin"].as_str() {out["messages"][i]["origin"]=json!(origin)}
        if m["role"]=="user" && !rows(&m["attachments"]).is_empty() {
            let list = rows(&m["attachments"]).iter().filter_map(|f| {
                let path = f["path"].as_str()?;
                let name = Path::new(path).file_name()?.to_str()?;
                Some(json!({"path":path,"name":name}))
            }).collect::<Vec<_>>();
            out["messages"][i]["attachments"] = json!(list);
        }
    }
    Ok(out)
}

pub fn decorate(mut v: V,q: Params) -> Result<V> {
    let accounts = account::list().unwrap_or_default();
    if accounts.is_empty() {return Ok(v)}
    if let Some(id) = q.get("id") {
        let (_,doc) = load_doc(id)?;
        if accounts.iter().any(|a|a["id"]==doc["account"]) {return write::live::decorate(view_doc(&doc)?)}
    } else {
        v["readOnly"]=json!(false);
        v["accounts"]=json!(accounts);
    }
    Ok(v)
}

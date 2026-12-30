use super::*;
mod index;
mod access;
mod removal;
pub(crate) use removal::local_record;
pub(super) fn check(id:&str)->Result<()>{access::check(id)}
pub use index::list;
const DIR: &str = "data/structured-chat";
static NAME: LazyLock<regex::Regex> = LazyLock::new(||
    regex::Regex::new(r"^chat-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$").unwrap());

pub(crate) fn valid_id(id:&str)->bool { NAME.is_match(id) }
pub(crate) fn exists(id:&str)->bool {
    if check(id).is_err(){return false}
    let path=Path::new(DIR).join(format!("{id}.json"));
    File::open(&path).is_ok() && crate::history::files::plain(&path).is_some_and(|m|m.is_file())
}

pub fn file(id: &str) -> Result<File> {
    if !valid_id(id) { return Err(MISSING) }
    File::open(Path::new(DIR).join(format!("{id}.json")))
}
pub fn load(id: &str) -> Result<(File,V)> {
    let db = file(id)?;
    let mut doc = db.read()?.ok_or(MISSING)?;
    if doc["id"] != id || !doc["messages"].is_array() { return Err(IO) }
    if doc["status"]=="stopped"{
        doc.as_object_mut().ok_or(IO)?.remove("pendingQuestions");
    }
    Ok((db,doc))
}

pub fn visible(id: &str) -> Result<(File,V)> {
    check(id)?;
    load(id)
}

pub fn save_new(doc: &V) -> Result<()> {
    let db = file(text(&doc["id"]))?;
    if db.read()?.is_some() { return Err(CONFLICT) }
    db.save(doc)
}

pub fn summary(c: &V, live: bool) -> V {
    let mut out = json!({});
    for k in ["id","title","agent","account","cwd","updatedAt","group","groupError","serverId","model","status","branch"] {
        if let Some(v) = c.get(k) { out[k] = v.clone() }
    }
    if !live && matches!(text(&c["status"]),"working"|"waiting"|"stopping") {
        out["status"] = json!("uncertain");
    }
    if let Some(id) = c["pendingQuestions"][0].get("id") { out["pendingQuestionId"] = id.clone() }
    let scheduled = |m: &V| text(&m["origin"]).split(':').next() == Some("schedule");
    if c["branch"].is_null() && scheduled(&c["messages"][0]) &&
        rows(&c["messages"]).iter().all(|m|m["role"] != "user" || scheduled(m)) {
        out["internalSession"] = json!(true);
    }
    out
}

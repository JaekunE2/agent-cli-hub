use super::*;

pub fn remove(id: &str) -> Result<()> {
    if id == "default" { return Err(bad("기존 서버는 설정 파일에서 관리합니다.")) }
    let file = File::open(SERVERS)?;
    let mut data = file.read()?.unwrap_or(json!([]));
    let list = data.as_array_mut().ok_or(IO)?;
    if id.is_empty() || !list.iter().any(|s| s["id"] == id) { return Err(UNKNOWN) }
    check_references(id)?;
    list.retain(|s| s["id"] != id);
    file.save(&data)
}

// Only deletion needs the potentially large chat directory. Never erase chats or perf data.
fn check_references(id: &str) -> Result<()> {
    let dir = Path::new("data/structured-chat");
    if !crate::settings::check(dir,true).map_err(|_| IO)? { return Ok(()) }
    let name = regex::Regex::new(r"^chat-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.json$").map_err(|_| IO)?;
    for entry in fs::read_dir(dir).map_err(|_| IO)? {
        let entry = entry.map_err(|_| IO)?;
        if !name.is_match(&entry.file_name().to_string_lossy()) { continue }
        let chat = File::open(entry.path())?.read()?.ok_or(IO)?;
        if chat["agent"] == "local" && chat["serverId"] == id {
            return Err(bad("이 서버에 연결된 대화가 있습니다."))
        }
    }
    Ok(())
}

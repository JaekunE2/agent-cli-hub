use super::*;
pub(super) fn id(t:&V)->Option<String>{
    if !matches!(text(&t["agent"]),"codex"|"claude"|"agy"|"cursor"|"gemini"|"local")||
        ["restoring","hibernation","dispatchPending","appSession","research","projectMerge"]
            .iter().any(|key|t[key]==true)||t["appId"].is_string()||t["projectTask"].is_object(){return None}
    let id=t["id"].as_str().map(String::from).or_else(||t["id"].as_u64().map(|i|i.to_string()))?;
    (!id.is_empty()&&id.len()<=16&&id.bytes().all(|b|b.is_ascii_digit())).then_some(id)
}
pub(super) fn event(t:&V,id:String,status:&str)->V{
    let mut event=json!({"agent":t["agent"],"target":format!("term:{id}"),"status":status});
    if t["operator"]==true{event["title"]="관제 세션".into()}
    else if let Some(title)=title(text(&t["customTitle"])){event["title"]=title.into()}
    event
}
// Never fall back to paths, prompts, commands or account names on the lock screen.
pub(in crate::push) fn title(s:&str)->Option<&str>{
    static RISK:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||
        regex::Regex::new(r"(?i)token|secret|password|bearer|api[_ -]?key|hub[_ ](progress|smart)|[a-z0-9_-]{20}").unwrap());
    let clean=s.trim();
    static GENERIC:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||
        regex::Regex::new(r"(?i)^(?:claude(?: code)?|codex|agy|cursor(?: agent)?|antigravity(?: cli)?|(?:windows )?powershell|windows terminal|pwsh|cmd)(?:\s|$)|\.(?:exe|bat|cmd|ps1)$").unwrap());
    if GENERIC.is_match(clean)||clean.is_empty()||clean.chars().count()>80||RISK.is_match(clean)||
        !clean.chars().all(|c|c.is_alphanumeric()||" -_().·".contains(c)){return None}
    Some(clean)
}

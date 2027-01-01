use super::V;
use regex::Regex;
use std::sync::LazyLock;

// A custom launch identifier can contain a private deployment name or path.
// Only recognisable provider families and fixed suffixes may leave the hub.
pub(super) fn allowed(agent:&str,id:&str)->bool{
    static CODEX:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"^(?:gpt-[0-9]{1,2}(?:\.[0-9]{1,2})?o?|o[1-9])(?:-(?:astra|sol|terra|luna|mini|nano|pro|codex|spark|max|chat|latest|[0-9]{4}-[0-9]{2}-[0-9]{2})){0,3}$"
    ).unwrap());
    static CLAUDE:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"^(?:claude-(?:[0-9](?:-[0-9])?-)?(?:opus|sonnet|haiku|fable)(?:-[0-9]{1,2}){0,2}(?:-[0-9]{8}|-latest)?|opus|sonnet|haiku|fable)(?:\[1m\])?$"
    ).unwrap());
    static AGY:LazyLock<Regex>=LazyLock::new(||Regex::new(
        r"^(?:gemini-(?:[0-9](?:\.[0-9])?(?:-(?:neon|carbon|argon|hydrogen|pro|flash)(?:-lite|-preview)?)?|helium|pro-orchestrator(?:-neon|-argon)?)|gpt-oss-120b|claude-(?:opus|sonnet)-5-5)(?:-(?:low|medium|high|xhigh))?$"
    ).unwrap());
    id.len()<=80&&match agent{
        "codex"=>CODEX.is_match(id),
        "claude"=>CLAUDE.is_match(id),
        "agy"=>AGY.is_match(id)||CLAUDE.is_match(id),
        "cursor"=>id=="auto"||CODEX.is_match(id)||CLAUDE.is_match(id)||AGY.is_match(id),
        _=>false,
    }
}

pub(crate) fn for_relay(row:&mut V){
    let agent=row["agent"].as_str().unwrap_or_default();
    let model=row["model"].as_str().is_some_and(|s|s.is_empty()||allowed(agent,s));
    let effort=row["effort"].as_str().is_some_and(|s|s.is_empty()||super::level(agent,s));
    if let Some(fields)=row.as_object_mut(){
        if !model{fields.remove("model");}
        if !effort{fields.remove("effort");}
    }
}

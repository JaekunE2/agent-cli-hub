use super::*;
use crate::library::files;

fn valid_id(id: &str) -> bool {
    (1..=48).contains(&id.len()) && id.as_bytes()[0].is_ascii_alphanumeric() &&
        id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b"-_".contains(&b))
}

fn ownership(id: &str, app: &V, previous: &V) -> Result<(), Fail> {
    let root = std::env::current_dir().map_err(|_| unavailable())?.join("local/plugins").join(id);
    if !files::directory(&root).map_err(|_| invalid())? { return Ok(()); }
    let owner = disk::read(&root.join(".store-app"), 256).ok_or_else(invalid)?;
    let owner = std::str::from_utf8(&owner).map_err(|_| invalid())?.trim();
    if !owner.is_empty() && (app["id"] == owner || previous["id"] == owner) { Ok(()) }
    else { Err(bad("이미 같은 ID의 로컬 플러그인이 있습니다.")) }
}

fn strings(v: &V, max: usize) -> Vec<&str> {
    rows(v).iter().filter_map(V::as_str).take(max).collect()
}

pub(super) fn describe(dir: &Path, app: &V, platform: &V, previous: &V) -> Result<V, Fail> {
    let rel = text(&app["hubPlugin"]);
    if rel.is_empty() { return Ok(V::Null); }
    let root = dir.join(path::relative(rel)?);
    let man = disk::read(&root.join("plugin.json"), 128*1024)
        .and_then(|b| disk::parse(&b))
        .ok_or_else(|| bad("앱의 hubPlugin 폴더에 올바른 plugin.json이 없습니다."))?;
    let id = text(&man["id"]);
    if !valid_id(id) || !path::safe_name(id) { return Err(bad("플러그인 ID가 올바르지 않습니다.")); }
    if man["apiVersion"].as_f64() != Some(1.) && man["apiVersion"] != "1" {
        return Err(bad("plugin.json에 지원하는 apiVersion 1을 선언하세요."));
    }
    let missing = compat::unmet(&man["requires"], platform);
    if !missing.is_empty() { return Err(bad(&missing.join(", "))); }
    path::files(&root, &man)?;
    ownership(id, app, previous)?;
    let provides: Vec<_> = man["provides"].as_object().into_iter().flat_map(|m| m.keys()).collect();
    Ok(json!({"id":id,"server":man["server"].is_string(),"cli":man["cli"].is_string(),
        "browserScripts":rows(&man["scripts"]),"routes":strings(&man["routes"],30),
        "commands":strings(&man["help"],10),"provides":provides}))
}

mod path;

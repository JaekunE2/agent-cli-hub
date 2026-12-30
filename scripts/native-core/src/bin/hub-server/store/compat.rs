use serde_json::{Value as V, json};
use std::{collections::HashSet, fs, io::Read, path::Path};

mod range;
mod extensions;
pub(crate) use extensions::list as plugin_catalog;

fn read(path: &Path, limit: u64) -> Option<String> {
    if !crate::settings::check(path, false).ok()? { return None; }
    let mut text = String::new();
    fs::File::open(path).ok()?.take(limit + 1).read_to_string(&mut text).ok()?;
    (text.len() <= limit as usize).then_some(text)
}

fn version(s: &str) -> Option<String> {
    let s = s.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}');
    let s = s.strip_prefix(['v','V']).unwrap_or(s);
    (s.len() <= 100 && s.starts_with(|c: char| c.is_ascii_digit()) &&
        s.bytes().all(|b| b.is_ascii_alphanumeric() || b".-+".contains(&b))).then(|| s.to_owned())
}

pub(crate) fn hub_version() -> String {
    if let Some(s) = read(Path::new("../VERSION"), 128).and_then(|s| version(&s)) { return s; }
    if let Some(pkg) = read(Path::new("package.json"), 1024 * 1024)
        .and_then(|s| serde_json::from_str::<V>(&s).ok()) {
        if let Some(s) = pkg["version"].as_str().and_then(version) { return s; }
    }
    // Standalone binaries have no Node package and the core crate version is unrelated.
    version(include_str!("../../../../../../VERSION")).unwrap_or_else(|| "0.0.0".into())
}

use crate::research_location::discover;
fn each(mut record:impl FnMut(&str,&V,bool)){
    discover(Path::new("plugins"),|id,m,_|record(id,m,false));
    if crate::settings::check(Path::new("local"), true).unwrap_or(false){
        discover(Path::new("local/plugins"),|id,m,_|record(id,m,true));
    }
}

pub(super) fn platform() -> V {
    let mut plugins = Vec::new();
    let mut seen = HashSet::new();
    each(|id,_,_|if seen.insert(id.to_owned()){plugins.push(id.to_owned())});
    json!({"hubVersion":hub_version(), "plugins":plugins})
}

pub(super) fn unmet(req: &V, platform: &V) -> Vec<String> {
    range::unmet(req, platform)
}

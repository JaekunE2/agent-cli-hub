use super::V;

use crate::research_location::versions::satisfies;

fn string(v: &V) -> String {
    match v {
        V::String(s) => s.clone(),
        V::Object(_) => "[object Object]".into(),
        V::Array(a) => a.iter().map(|x| if x.is_null() { String::new() } else { string(x) })
            .collect::<Vec<_>>().join(","),
        _ => v.to_string(),
    }
}

pub(super) fn unmet(req: &V, platform: &V) -> Vec<String> {
    let mut out = Vec::new();
    let version = platform["hubVersion"].as_str().unwrap_or("0.0.0");
    let ccd = &req["ccd"];
    if !ccd.is_null() && ccd != false && ccd.as_f64() != Some(0.) {
        let range = string(ccd);
        if !satisfies(version, &range) { out.push(format!("CCD {range} 필요 (이 허브 {version})")); }
    }
    for plugin in req["plugins"].as_array().into_iter().flatten() {
        let id = string(plugin);
        if !platform["plugins"].as_array().is_some_and(|ids| ids.iter().any(|p| p == &id)) {
            out.push(format!("플러그인 {id} 필요"));
        }
    }
    out
}

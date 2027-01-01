use super::*;

fn asset_details(v: &V) -> V {
    if !v.is_object() {
        return V::Null;
    }
    let mut out = json!({});
    if let Some(name) = v["name"].as_str() {
        out["name"] = name.into();
    }
    if let Some(url) = v["url"].as_str().filter(|u| u.starts_with("https://github.com/")) {
        out["url"] = url.into();
    }
    if let Some(size) = v["size"].as_u64() {
        out["size"] = json!(size);
    }
    for field in ["digest", "checksum", "sha256"] {
        if let Some(s) = v[field].as_str() {
            out[field] = s.into();
        }
    }
    out
}

pub(super) fn details(v: &V) -> V {
    if !v.is_object() {
        return V::Null;
    }
    let mut out = json!({});
    for field in [
        "source",
        "tag",
        "version",
        "name",
        "publishedAt",
        "notes",
        "updatedAt",
        "previousVersion",
        "from",
        "foundAt",
        "checksum",
        "sha256",
    ] {
        if let Some(s) = v[field].as_str() {
            out[field] = s.into();
        }
    }
    if let Some(url) = v["url"].as_str().filter(|u| u.starts_with("https://github.com/")) {
        out["url"] = url.into();
    }
    for asset_key in ["desktopAsset", "updateAsset", "checksumAsset", "manifestAsset"] {
        if v[asset_key].is_object() {
            out[asset_key] = asset_details(&v[asset_key]);
        }
    }
    if v["versionMismatch"].is_object() {
        out["versionMismatch"] = v["versionMismatch"].clone();
    }
    for flag in ["detachedHead", "stashed"] {
        if let Some(b) = v[flag].as_bool() {
            out[flag] = json!(b);
        }
    }
    if v["audit"].is_object() {
        out["audit"] = v["audit"].clone();
    }
    out
}

pub(super) fn get(v: &V, relay: bool, terms: &[V]) -> V {
    let local_summary = actions::fast_local_summary();
    let local_ver = local_summary["version"]
        .as_str()
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .unwrap_or_else(crate::store::hub_version);
    let setting = policy(&v["policy"]).unwrap_or("ask");
    let target = &v["available"];
    let available = target.is_object() && actions::compare_semver(text(&target["version"]), &local_ver).is_gt();
    let pending = available && setting != "off" && v["skip"] != target["version"];
    let count = terms
        .iter()
        .filter(|t| t["exited"].is_null() && t["hibernation"].is_null())
        .count();
    let (running_hash, disk_hash, restart_pending) =
        crate::dashboard::home::integrity::display_status();
    let progress = actions::current_progress();
    let mut preflight = actions::cached_preflight(terms);
    if relay && preflight.is_object() {
        preflight["dirtyFiles"] = json!([]);
    } else if !preflight.is_object() {
        preflight = json!({
            "runningTerms": count,
            "ptySurvives": true,
            "isGitRepo": local_summary["isGitRepo"],
            "branch": local_summary["branch"],
        });
    }
    let audit = if v["audit"].is_object() {
        v["audit"].clone()
    } else {
        json!({
            "checkedAt": v["checkedAt"].as_str(),
            "scope": "update-state",
        })
    };
    let mut out = json!({
        "local": {
            "version": local_ver,
            "displayVersion": format!("v{local_ver}"),
            "isGitRepo": local_summary["isGitRepo"],
            "branch": local_summary["branch"],
            "commit": local_summary["commit"],
        },
        "checkedAt": v["checkedAt"].as_str(),
        "skip": v["skip"].as_str(),
        "policy": setting,
        "available": available.then(|| details(target)),
        "pending": pending,
        "progress": progress,
        "preflight": preflight,
        "rollback": if relay { V::Null } else if v["pendingUpdate"].is_object() {
            v["pendingUpdate"].clone()
        } else if v["rollback"].is_object() { v["rollback"].clone() } else { V::Null },
        "recoveryRequired": !relay && v["pendingUpdate"].is_object() && progress["active"] != true,
        "restartPending": restart_pending,
        "runningHash": running_hash,
        "diskHash": disk_hash,
        "audit": audit,
        "capabilities": {
            "cachedOnly": relay,
            "preferences": !relay,
            "check": !relay,
            "apply": !relay && local_summary["isGitRepo"] == true,
            "rollback": !relay && local_summary["isGitRepo"] == true,
        }
    });
    if !relay {
        if out["recoveryRequired"] == true {
            out["pending"] = false.into();
        } else {
            out["postUpdateNote"] = details(&v["postUpdateNote"]);
        }
        out["error"] = v["error"].as_str().into();
    }
    out
}

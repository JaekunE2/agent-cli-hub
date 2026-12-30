use super::Error::{self, Invalid};
use serde_json::{json, Value as V};
use std::collections::{HashMap, HashSet};
type Result<T> = std::result::Result<T, Error>;

#[path="projects/fields.rs"] mod fields;
#[path="projects/graph.rs"] mod graph;
#[path="projects/kind.rs"] mod kind;
#[path="projects/paths.rs"] mod paths;
#[path="projects/tasks.rs"] mod tasks;

fn valid_id(id: &str) -> bool {
    id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        && !matches!(id, "constructor" | "__proto__" | "__defineGetter__" | "__defineSetter__"
            | "__lookupGetter__" | "__lookupSetter__" | "hasOwnProperty" | "isPrototypeOf"
            | "propertyIsEnumerable" | "toString" | "valueOf" | "toLocaleString")
}

pub(super) fn clean(input: &V, now: u64) -> Result<V> {
    let projects = input.as_array().or_else(|| input["projects"].as_array()).ok_or(Invalid)?;
    let mut seen = HashSet::new();
    let mut rows = Vec::new();
    for project in projects {
        let id = fields::text(&project["id"], 80, true)?;
        if !valid_id(id) || !seen.insert(id) { return Err(Invalid); }
        let name = fields::text(&project["name"], 120, true)?;
        let cwd = fields::text(&project["cwd"], 1000, true)?;
        let goal = fields::optional(&project["goal"], 6000)?;
        let agent = fields::agent(project, "codex")?;
        let versions = fields::versions(&project["versions"])?;
        let tasks = tasks::clean(&project["tasks"], &versions)?;
        // Only copy portable fields. Imported cards have no live terminals or automation.
        let mut row = json!({
            "id":id, "name":fields::trim(name), "cwd":fields::trim(cwd), "goal":goal,
            "agent":agent, "account":"", "model":"", "effort":"", "termIds":[],
            "autopilot":false, "autoCloseDoneTerms":false, "revision":1,
            "pausedAt":now, "updatedAt":now
        });
        row["versions"] = V::Array(versions);
        row["tasks"] = V::Array(tasks);
        if let Some(s) = project.get("decisions") {
            let value = fields::trim(fields::text(s, 3000, false)?);
            if !value.is_empty() { row["decisions"] = json!(value); }
        }
        if fields::truthy(&project["archivedAt"]) { row["archivedAt"] = json!(now); }
        rows.push(row);
    }
    let mut out = json!({"links":{}, "hidden":[]});
    out["projects"] = V::Array(rows);
    Ok(out)
}

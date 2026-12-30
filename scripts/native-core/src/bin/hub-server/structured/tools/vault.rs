use super::*;
use crate::library::files;
#[derive(Clone)]
pub(super) struct Catalog{root:PathBuf,pub(super) skills:Vec<String>}

fn allowed(name:&str,cfg:&V,removed:&V)->bool{
    name.len()<=100 && !name.starts_with('.') && name.chars().all(|c|c.is_alphanumeric()||"-_.".contains(c))
        && !name.is_empty() && cfg["enabled"]!=false && rows(&cfg["targets"]).iter().any(|s|s=="local")
        && (cfg["requiredMcps"].is_null() || cfg["requiredMcps"]==json!([]))
        && !rows(removed).iter().any(|s|text(s).to_lowercase()==name.to_lowercase())
}
fn manifest(vault:&Path)->Option<V>{
    let bytes=files::read(&vault.join("manifest.json"),1048576).ok()??;
    serde_json::from_slice(bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&bytes)).ok()
}

fn load()->Option<Catalog>{
    let vault=crate::snippets::vault().ok()?;
    if !files::directory(&vault).ok()?{return None}
    catalog(&vault)
}

pub(super) fn catalog(vault:&Path)->Option<Catalog>{
    let data=manifest(vault)?;
    let root=vault.join("skills");
    if !files::directory(&root).ok()?{return None}
    let skills=data["skills"].as_object()?.iter().filter(|(name,cfg)|allowed(name,cfg,&data["removedSkills"]))
        .take(100).filter_map(|(name,_)|{
            let dir=root.join(name);
            if !files::directory(&dir).ok()?{return None}
            let m=crate::history::files::plain(&dir.join("SKILL.md"))?;
            (m.is_file() && m.len()<=48000).then(||name.clone())
        }).collect::<Vec<_>>();
    (!skills.is_empty()).then_some(Catalog{root,skills})
}

mod read;

use super::*;

mod docs;
mod plugin;
mod settings;
pub(super) use settings::display;

fn bad(message: &str) -> Fail { fail(Code::BAD_REQUEST, message) }

pub(super) fn preview(app: &V, raw: &V, entry: &V, source: &V, previous: &V) -> Result<V, Fail> {
    let dir = Path::new(text(&app["cwd"]));
    if !dir.is_absolute() || !crate::library::files::directory(dir).unwrap_or(false) {
        return Err(bad("앱 폴더를 확인하세요."));
    }
    let platform = compat::platform();
    let plugin = plugin::describe(dir, app, &platform, previous)?;
    let scripts = docs::scripts(dir)?;
    let (fields,values) = display(app,previous,source);
    let commands: Vec<_> = rows(&app["actions"]).iter().map(|a|
        json!({"label":a["label"],"cmd":a["cmd"],"kind":a["kind"]})).collect();
    let entries = |kind: &str| fields.iter().filter(|s| {
        if kind == "port" { text(&s["key"]).ends_with("PORT") } else { s["type"] == kind }
    }).map(|s| json!({"label":s["label"],"value":s["default"]})).collect::<Vec<_>>();
    let requires = &raw["requires"];
    let mut out = json!({
        "name":app["name"],"description":app["description"],"actions":app["actions"],"url":app["entryUrl"],
        "hasSetup":scripts.contains(&"setup.ps1"),"settings":fields,"hubPlugin":text(&plugin["id"]),
        "author":text(&entry["author"]),"verified":entry["verified"]==true,"registry":text(&entry["registry"]),
        "readme":docs::read(dir,"README.md",16000),"whatsNew":docs::changes(dir),
        "installs":{
            "scripts":scripts,"commands":commands,"ports":entries("port"),"folders":entries("path"),
            "hosts":entries("url"),"webView":app["entryUrl"],"plugin":plugin
        },
        "requires":requires,"unmet":compat::unmet(requires,&platform),
        "installedDigest":text(&previous["storeSource"]["digest"]),"installedId":text(&previous["id"]),
        "currentSettings":values
    });
    for key in ["key","repo","version","digest","manifestId","commit","dirty"] {
        if let Some(value) = source.get(key) { out[key] = value.clone(); }
    }
    Ok(out)
}

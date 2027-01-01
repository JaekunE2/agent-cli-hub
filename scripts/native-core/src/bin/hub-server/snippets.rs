use axum::{http::StatusCode as Code, routing::get, Json, Router};
use crate::sessions::disk::File;
use serde_json::{json, Value as V};
use std::sync::Mutex;

mod edit;
mod commands;
mod frontmatter;
mod catalog;
pub(crate) use catalog::{project_vault,install_learned,learned_active,learning_vault,McpReader};
pub(crate) mod playbook;
pub(crate) use commands::slash;
type Reply = (Code, Json<V>);
type Fail = (Code, &'static str);
const IO: Fail = (Code::SERVICE_UNAVAILABLE, "스니펫 저장소를 확인하세요. 기존 데이터를 유지했습니다.");
const NAME: &str = "slash-snippets.json";
pub(crate) static WRITE: Mutex<()> = Mutex::new(());

pub(crate) fn routes() -> Router<crate::Hub> {
    use axum::extract::{State,Query};
    catalog::routes().merge(playbook::routes()).route("/api/slash-commands",get(|State(h),Query(q)|slash(h,q)))
        .route("/api/slash-snippets", get(|| run(None))
        .post(|Json(b): Json<V>| run(Some(b))))
}
pub(crate) async fn run(b: Option<V>) -> Reply {
    match tokio::task::spawn_blocking(move || handle(b)).await.unwrap_or(Err(IO)) {
        Ok(v) => (Code::OK, Json(v)),
        Err((code, msg)) => (code, Json(json!({"ok":false,"error":msg}))),
    }
}

pub(crate) fn vault() -> Result<std::path::PathBuf, Fail> {
    vault_selection().map(|(root,_)|root)
}
fn vault_selection() -> Result<(std::path::PathBuf,bool), Fail> {
    let config = File::open("config.json")?.read()?.unwrap_or(json!({}));
    if !config.is_object() { return Err(IO) }
    let dir = match &config["vaultDir"] {
        V::Null => "",
        V::String(s) => s,
        _ => return Err(IO),
    };
    let cwd = std::env::current_dir().map_err(|_| IO)?;
    let root = if dir.is_empty() {
        cwd.parent().ok_or(IO)?.join("vault")
    } else {
        std::path::absolute(cwd.join(dir)).map_err(|_| IO)?
    };
    crate::library::files::absolute(root.to_str().ok_or(IO)?).map_err(|_| IO).map(|root|(root,dir.is_empty()))
}

pub(crate) fn merge(list:&mut Vec<V>, row:&V)->Result<(),Fail>{edit::apply(list,row)}

fn handle(b: Option<V>) -> Result<V, Fail> {
    let _lock = WRITE.lock().map_err(|_| IO)?;
    let file = File::open(vault()?.join(NAME))?;
    let mut doc = match file.read()? {
        Some(v) => v,
        None => File::open(std::path::Path::new("data").join(NAME))?.read()?.unwrap_or(json!([])),
    };
    let list = doc.as_array_mut().ok_or(IO)?;
    if let Some(body) = b {
        edit::apply(list, &body)?;
        file.save(&doc)?;
    }
    Ok(json!({"ok":true,"snippets":doc.as_array().ok_or(IO)?.iter()
        .filter(|s|s["name"].is_string() && s["prompt"].is_string()).collect::<Vec<_>>()}))
}

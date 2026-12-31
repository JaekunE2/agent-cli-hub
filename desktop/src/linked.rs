use crate::{backend, hub, overview};
use std::{fs, path::{Path, PathBuf}, sync::Mutex};
use tauri::{Manager, Url};

static ACTIVE: Mutex<Option<PathBuf>> = Mutex::new(None);

pub fn active() -> Option<PathBuf> {
    ACTIVE.lock().ok()?.clone()
}

fn folder(path: &Path) -> Result<PathBuf, String> {
    [path.to_owned(), path.join("hub")].into_iter()
        .find(|p| p.is_absolute() && p.is_dir() &&
            ((p.join("server.js").is_file() && p.join("ptyhost.js").is_file()) ||
             (p.file_name().is_some_and(|name|name.eq_ignore_ascii_case("hub")) &&
              p.parent().is_some_and(|root|root.join("runtime/hub-server.exe").is_file() &&
                root.join("runtime/ptyhost.exe").is_file()))))
        .ok_or_else(|| "기존 Agent CLI Hub의 프로젝트 폴더 또는 hub 폴더를 선택하세요.".into())
}

async fn attach(dir: &Path, mut page: Url) -> Result<Url, String> {
    let port = page.port_or_known_default().ok_or("포트 번호를 확인하세요.")?;
    let endpoint = page.join("api/overview").map_err(|e| e.to_string())?;
    let token = backend::token(dir, &page);
    match overview::probe(&hub::client()?, &endpoint, token, port).await {
        overview::Readiness::Ready(token) => {
            page.query_pairs_mut().append_pair("t", &token);
            Ok(page)
        }
        _ => Err(format!("포트 {port}의 기존 허브에 연결하지 못했습니다. 서버 실행 상태와 선택한 폴더를 확인하세요.")),
    }
}

pub async fn resolve(window: &tauri::WebviewWindow, mode: &str) -> Result<Option<Url>, String> {
    let root = window.path().app_local_data_dir().map_err(|e| e.to_string())?;
    let file = root.join(format!("connection-{}.txt", hub::port()?));
    if mode == "local" {
        match fs::remove_file(&file) {
            Ok(()) => (),
            Err(e) if e.kind()==std::io::ErrorKind::NotFound => (),
            Err(e) => return Err(e.to_string()),
        }
        *ACTIVE.lock().unwrap() = None;
        return Ok(None);
    }
    let selected = mode=="existing";
    let path = if selected {
        crate::bridge::pick_folder(window.clone(), None).await?
            .ok_or("폴더 선택을 취소했습니다.")?
    } else {
        match fs::read_to_string(&file) {
            Ok(path) => PathBuf::from(path),
            Err(e) if e.kind()==std::io::ErrorKind::NotFound => {
                let local = backend::directory()?;
                if mode=="auto" && hub::side() && local.join("config.json").is_file() {
                    return Ok(None);
                }
                if mode=="auto" && crate::integrity::packaged()
                    && backend::token(&local, &hub::base_url()?).is_none() {
                    return Err("처음 사용할 허브를 선택하세요.".into());
                }
                return Ok(None);
            }
            Err(e) => return Err(e.to_string()),
        }
    };
    let dir = folder(&path)?;
    let url = attach(&dir, hub::base_url()?).await?;
    if selected {
        fs::create_dir_all(&root).map_err(|e| e.to_string())?;
        fs::write(file,dir.to_str().ok_or("폴더 경로를 저장할 수 없습니다.")?).map_err(|e|e.to_string())?;
    }
    *ACTIVE.lock().unwrap() = Some(dir);
    Ok(Some(url))
}

#[cfg(test)]
mod tests;
pub mod transfer;
pub mod supplement;

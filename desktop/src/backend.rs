use std::{
    env, fs,
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
};
use tauri::Url;

#[cfg(test)]
mod tests;

#[cfg(not(hub_packaged))]
mod source;

pub fn directory() -> Result<PathBuf, String> {
    #[cfg(not(hub_packaged))]
    { source::directory() }
    #[cfg(hub_packaged)]
    {
        let mut root = env::current_exe().map_err(|e| e.to_string())?;
        root.pop();
        Ok(root.join("hub"))
    }
}

pub fn token(dir: &Path, base: &Url) -> Option<String> {
    let valid = |value: &str| {
        !value.is_empty()
            && value.len() <= 1024
            && value.bytes().all(|byte| byte.is_ascii_graphic())
    };
    if let Ok(raw) = fs::read_to_string(dir.join(".token")) {
        if valid(raw.trim()) {
            return Some(raw.trim().to_owned());
        }
    }
    let raw = fs::read_to_string(dir.join("url.txt")).ok()?;
    let url = Url::parse(raw.trim()).ok()?;
    if url.origin() != base.origin()
        || url.path() != "/"
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return None;
    }
    url.query_pairs()
        .find(|(key, value)| key == "t" && valid(value))
        .map(|(_, value)| value.into_owned())
}

pub(crate) fn runtime_dir(dir: &Path) -> Result<PathBuf, String> {
    #[cfg(hub_packaged)]
    { Ok(dir.parent().ok_or("Missing installation root")?.join("runtime")) }
    #[cfg(not(hub_packaged))]
    { source::runtime_dir(dir) }
}

#[cfg(any(hub_packaged,test))]
fn native_command(dir: &Path) -> Result<Command, String> {
    let root = dir.parent().ok_or("Missing installation root")?;
    let mut command = Command::new(root.join("runtime").join("hub-server.exe"));
    command.env("CCD_NATIVE_RELAY","1").env_remove("NODE_OPTIONS").env_remove("NODE_PATH");
    Ok(command)
}

pub fn start(dir: &Path, port: u16, pty: Option<(u16,u32)>) -> Result<Child, String> {
    launch(dir, port, pty, None)
}

pub(super) fn launch(dir: &Path, port: u16, pty: Option<(u16,u32)>, recovery: Option<&str>) -> Result<Child, String> {
    if dir.join(".import-pending").try_exists().map_err(|e| e.to_string())? {
        return Err("데이터 이전이 중단됐습니다. 데이터 가져오기에서 같은 원본 폴더를 다시 선택하세요.".into());
    }
    let stderr = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join("server-stderr.log"))
        .map(Stdio::from)
        .unwrap_or_else(|_| Stdio::null());
    #[cfg(hub_packaged)]
    let mut command = native_command(dir)?;
    #[cfg(not(hub_packaged))]
    let mut command = source::command(dir)?;
    command
        .env_remove("CCD_PTY_PID")
        .env_remove("CCD_RECOVERY_FROM")
        .current_dir(dir)
        .env("CCD_PORT", port.to_string())
        .env("CCD_DESKTOP_LAUNCHER", "1")
        .env_remove("__COMPAT_LAYER")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(stderr);
    if crate::hub::side() {
        command.env("CCD_PTY_PORT","17779").env("CCD_USAGE_URL","disabled");
        for key in ["CCD_USAGE_RESTART","CCD_NATIVE_RELAY","CCD_TELEGRAM","CCD_AUTOPILOT",
                    "CCD_RECOVER","CCD_SCHEDULES","CCD_GPU_GRANT","CCD_CALENDAR_WRITE"] {
            command.env(key,"0");
        }
    }
    if let Some(source) = recovery { command.env("CCD_RECOVERY_FROM", source); }
    if let Some((port,pid)) = pty {
        command.env("CCD_PTY_PID",pid.to_string());
        command.env("CCD_PTY_PORT", port.to_string());
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const DETACHED_PROCESS: u32 = 0x0000_0008;
        command.creation_flags(DETACHED_PROCESS);
    }
    command
        .spawn()
        .map_err(|error| format!("Could not start Hub server ({error})."))
}

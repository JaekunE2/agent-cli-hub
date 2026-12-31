use std::{env, fs, process};
use tauri::Manager;

pub fn command(verified: bool) {
    let mut args = env::args().skip(1);
    if args.next().as_deref() != Some("--local-restart-server") { return; }
    let Some(pid) = args.next().and_then(|s| s.parse::<u32>().ok()).filter(|n| *n > 0) else {
        process::exit(2);
    };
    if !verified || args.next().is_some() { process::exit(2); }
    let result = tauri::async_runtime::block_on(async {
        crate::service::change_checked(&mut None, true, Some(pid)).await
    });
    process::exit(if result.is_ok() { 0 } else { 3 });
}

// Only an updater with write access to this installation can request a tray-only exit.
pub fn handoff(app: &tauri::AppHandle, args: &[String]) -> bool {
    if args.get(1).map(String::as_str) != Some("--local-handoff") { return false; }
    if !crate::integrity::packaged() || args.len() != 4 || args[2] != process::id().to_string()
        || args[3].len() != 32 || !args[3].bytes().all(|b| b.is_ascii_hexdigit()) { return true; }
    let Ok(dir) = crate::backend::directory() else { return true; };
    let flag = dir.join("../.hub-handoff");
    if fs::read_to_string(flag).is_ok_and(|s| s == args[3]) &&
        app.state::<crate::Server>().try_lock().is_ok() {
        app.exit(0);
    }
    true
}

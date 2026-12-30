use super::*;
use std::{sync::Mutex, time::{Instant, SystemTime, UNIX_EPOCH}};
use tauri::{AppHandle, Manager};

#[path="../../../scripts/native-core/src/instance.rs"] mod instance;
mod policy;
mod restart;
#[cfg(test)] mod tests;
#[derive(Clone, Copy)]
struct Owner { hub: u32, host: u32, port: u16 }
static READY: Mutex<Option<Owner>> = Mutex::new(None);

// Reuse the launcher's authenticated overview. Never restart a process based on HTTP latency.
fn capture(body: &Value) -> Option<Owner> {
    let services = &body["services"];
    let local = &services["hub"];
    let host = &services["ptyHost"];
    if local["ok"] != true || local["runtime"] != "rust" || local["port"] != 7777 || host["ok"] != true { return None; }
    let owner = Owner {
        hub: pid(&local["pid"]).ok()?,
        host: pid(&host["pid"]).ok()?,
        port: u16::try_from(host["port"].as_u64()?).ok().filter(|v| *v != 0)?,
    };
    (owner.hub != owner.host && owner.port != 7777).then_some(owner)
}

fn candidate(last: Option<Owner>, id: u32, clean: bool, linked: bool) -> Option<Owner> {
    last.filter(|v| !clean && !linked && v.hub == id)
}
fn previous(id: u32, clean: bool) -> Option<Owner> {
    candidate(*READY.lock().ok()?, id, clean, crate::linked::active().is_some())
}

pub(crate) fn start(app: AppHandle) {
    if !crate::integrity::packaged() || hub::port().ok() != Some(7777)
        || !instance::enabled(7777, "CCD_WATCHDOG") || !instance::enabled(7777, "CCD_RECOVER") { return; }
    tauri::async_runtime::spawn(async move {
        let mut policy = policy::Policy::default();
        let mut lost = None;
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(1)).await;
            let state = app.state::<crate::Server>();
            let Ok(mut slot) = state.try_lock() else { continue };
            let Some(child) = slot.as_mut() else { continue };
            let Ok(Some(status)) = child.try_wait() else { continue };
            let id = child.id();
            let Some(owner) = previous(id, status.success()) else { continue };
            if lost.map(|(p,_)| p) != Some(id) {
                lost = Some((id, SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis()));
            }
            if !policy.observe(id, Instant::now()) { continue; }
            let source = format!("{id},{},{}", lost.unwrap().1, status.code().unwrap_or(-1));
            match restart::run(owner, &source).await {
                Ok(new) => {
                    if let Ok(mut v) = READY.lock() { *v = Some(Owner { hub: new.id(), ..owner }); }
                    *slot = Some(new);
                }
                Err(_) => policy.abort(id),
            }
        }
    });
}
pub(crate) fn observed(body: &Value) {
    if let Some(owner) = capture(body) {
        if let Ok(mut slot) = READY.lock() { *slot = Some(owner); }
    }
}
pub(crate) use restart::reattach;

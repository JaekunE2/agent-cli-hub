use super::*;
use std::{path::PathBuf,sync::atomic::{AtomicBool,Ordering},time::Duration};
static CONFIGURED:AtomicBool=AtomicBool::new(false);
static RUNNING:AtomicBool=AtomicBool::new(false);

pub(super) fn init(c:&V){
    if c["telegram"]==false{return}
    let Ok(root)=std::env::current_dir()else{return};
    let path=std::env::var_os("CCD_TELEGRAM_SECRET").map(PathBuf::from)
        .or_else(||c["telegram"]["secretFile"].as_str().map(PathBuf::from))
        .unwrap_or_else(||{
            let dir=c["secretsDir"].as_str().or_else(||c["calendar"]["secretsDir"].as_str()).unwrap_or("data/secrets");
            PathBuf::from(dir).join("ccd-telegram.json")
        });
    let raw=root.join(path);
    let Ok(p)=crate::library::files::absolute(&raw.to_string_lossy())else{return};
    if !p.parent().is_some_and(|d|crate::library::files::directory(d).unwrap_or(false)){return}
    if crate::history::files::plain(&p).is_some_and(|m|m.is_file()){
        CONFIGURED.store(true,Ordering::Release);
    }
}
pub(super) fn enabled()->bool{CONFIGURED.load(Ordering::Acquire)}
pub(super) fn status()->V{json!({"running":RUNNING.load(Ordering::Acquire)})}

#[cfg(windows)]
fn active()->Option<bool>{
    use std::time::UNIX_EPOCH;
    let path=std::env::current_dir().ok()?.join("telegram-bridge.pid");
    let m=crate::history::files::plain(&path)?;
    let updated=m.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64;
    let bytes=crate::library::files::read(&path,32).ok()??;
    let pid=std::str::from_utf8(&bytes).ok()?.trim().parse::<u32>().ok().filter(|n|*n>0)?;
    let (stamp,_)=crate::sessions::metrics::windows::time(pid)?;
    Some((stamp/10000).saturating_sub(11644473600000)<=updated)
}
#[cfg(not(windows))]
fn active()->Option<bool>{None}
pub(super) fn start(h:&Hub){
    if !enabled()||!crate::instance::enabled(h.port,"CCD_TELEGRAM"){return}
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        loop{
            let live=spawn_blocking(active).await.ok().flatten().unwrap_or(false);
            RUNNING.store(live,Ordering::Release);
            tokio::select!{
                _=stop.changed()=>return,
                _=tokio::time::sleep(Duration::from_secs(30))=>{}
            }
        }
    });
}

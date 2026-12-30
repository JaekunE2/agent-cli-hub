use super::*;
use crate::{history::files::plain,library::files};
use std::{env,fs};
use sha2::{Digest,Sha256};
mod profiles;
mod state;
pub(super) use state::job_summary;
mod bridge;
pub(super) use bridge::start as listen;
mod cli;
pub(super) fn note_target()->Result<String>{cli::default_identity()}
pub(super) fn send_note(h:&Hub,v:&V)->Result<V>{state::send(h,"send",v)}
#[cfg(test)]mod tests;
mod relay;
pub(super) use relay::recovery::start;
mod setup;
pub(crate) use setup::status;
mod api;
pub(super) use api::routes;
const INVALID:Error=(Code::BAD_REQUEST,"Dots 계정, 대상, 요청 형식을 확인하세요.");
const LOGIN:Error=(Code::CONFLICT,"선택한 Dots 계정의 로그인을 확인하세요.");
static WRITE:Mutex<()>=Mutex::new(());
#[cfg(not(test))]
fn base()->Result<PathBuf>{
    std::env::current_dir().map(|p|p.join("data")).map_err(|_|IO)
}
#[cfg(test)]
static TEST_ROOT:Mutex<Option<PathBuf>>=Mutex::new(None);
#[cfg(test)]
fn base()->Result<PathBuf>{TEST_ROOT.lock().unwrap().clone().ok_or(IO)}
fn file(name:&str)->Result<File>{File::open(base()?.join(name))}
const GUIDE:&str=include_str!("dots/guide.txt");
fn dispatch(h:Hub,op:&str,b:&V)->Result<V>{
    match op{
        "guide"=>Ok(json!({"ok":true,"guide":GUIDE,"guideVersion":3})),
        "send"|"send-files"|"handoff-session"|"handoff-session-files"=>state::send(&h,op,b),
        "run" if b["action"]=="send"=>cli::deliver(op,b),
        "run"|"list"|"messages"|"insights"|"query-all"=>cli::query(op,b),
        "login"|"install"|"mcp-register"=>setup::run(&h,op,b),
        "profiles"=>profiles::change(b),
        "relay/diagnose"=>relay::diagnose(),
        _ if op.starts_with("relay/")=>relay::proxy(&op[6..],b),
        _=>state::route(&h,op,b)
    }
}

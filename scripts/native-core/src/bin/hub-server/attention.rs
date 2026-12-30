use super::{alerts::{Reads,identify,projects,schedule},events,Hub,settings};
use std::{fs,path::Path,sync::Mutex,time::SystemTime};
use axum::{extract::State,http::StatusCode,Json};
use serde_json::{Value as V,json};
type Cache=Option<(SystemTime,u64,Vec<V>)>;
#[derive(Default)]
struct Inbox{board_file:Option<String>,board:Cache,reads:Option<Reads>,projects:Cache,schedules:Cache}
static STORE:Mutex<Option<Inbox>>=Mutex::new(None);
const FILE:&str="data/attention-seen.json";

fn checked(path:&Path)->Option<bool>{
    if !settings::check(Path::new("data"),true).ok()?{return Some(false)}
    let meta=match path.symlink_metadata(){
        Ok(v)=>v,Err(e) if e.kind()==std::io::ErrorKind::NotFound=>return Some(false),_=>return None
    };
    #[cfg(windows)]{
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes()&0x400!=0{return None}
    }
    (meta.is_file()&&meta.len()<=32*1024*1024).then_some(true)
}
fn refresh(file:&str,cache:&mut Cache,build:fn(&V)->Vec<V>)->Option<()>{
    let path=Path::new(file);
    if !checked(path)?{*cache=None;return Some(())}
    let m=fs::metadata(path).ok()?;
    let stamp=m.modified().ok()?;
    if cache.as_ref().is_some_and(|c|c.0==stamp&&c.1==m.len()){return Some(())}
    let data:V=serde_json::from_slice(&fs::read(path).ok()?).ok()?;
    *cache=Some((stamp,m.len(),build(&data).into_iter().map(identify).collect()));
    Some(())
}
fn reads(store:&mut Inbox)->Option<&mut Reads>{
    let file=Path::new(FILE);
    if store.reads.is_none(){
        checked(file)?;
        store.reads=Reads::load(file).ok();
    }
    store.reads.as_mut()
}
mod board;
pub(crate) use board::select as select_board;
pub fn list(local:bool)->Option<Vec<V>>{
    let mut guard=STORE.lock().ok()?;
    let s=guard.get_or_insert_with(Inbox::default);
    reads(s)?;
    refresh("data/projects.json",&mut s.projects,projects::notices)?;
    refresh("data/schedules.json",&mut s.schedules,schedule::notices)?;
    if local{board::update(s)}
    let read=s.reads.as_ref()?;
    let checks=verification::notices();
    Some([s.projects.as_ref(),s.schedules.as_ref(),s.board.as_ref().filter(|_|local)].into_iter().flatten().flat_map(|c|&c.2)
        .chain(&checks).filter(|row|read.unread(row)).take(60).cloned().collect())
}
mod verification;
mod route;
pub use route::mark;

use super::*;
use crate::projects::options::{login,observe_swap};
use std::sync::LazyLock;
const MAX:Duration=Duration::from_secs(20);
#[derive(Default)]
struct Cache{
    items:Vec<V>,since:Option<Instant>,failed:bool,
    bin:Option<PathBuf>,last:Option<Instant>
}
#[derive(Default)]
struct Pool{state:Mutex<Cache>,done:Condvar}
static LOCAL:LazyLock<Pool>=LazyLock::new(Default::default);
static LIST:LazyLock<Pool>=LazyLock::new(Default::default);
pub(super) fn start(bin:&Path,force:bool,target:Option<String>)->Result<()>{
    begin(bin,Some((force,target)))
}
fn begin(bin:&Path,action:Option<(bool,Option<String>)>)->Result<()>{
    let local=action.is_some();
    let pool:&'static Pool=if local{&LOCAL}else{&LIST};
    let (force,target)=action.unwrap_or_default();
    let mut c=pool.state.lock().map_err(|_|IO)?;
    if c.since.is_some(){
        return if target.is_some()||c.bin.as_deref()!=Some(bin){Err(CONFLICT)}else{Ok(())}
    }
    if c.bin.as_deref()!=Some(bin){*c=Cache{bin:Some(bin.to_owned()),..Default::default()}}
    if target.is_none()&&c.last.is_some_and(|v|v.elapsed()<Duration::from_secs(
        if force{1}else if c.failed{15}else{90})){return Ok(())}
    let path=bin.to_owned();
    if local{login::observe(&[])}
    c.since=Some(Instant::now());
    std::thread::Builder::new().name("agy-accounts".into()).spawn(move||{
        let data=std::panic::catch_unwind(||executable::run(&path,force,target.as_deref())).ok().flatten();
        if let Ok(mut state)=pool.state.lock(){
            state.since=None;
            state.last=Some(Instant::now());
            state.failed=data.is_none();
            if local{
                login::observe(data.as_deref().unwrap_or_default());
                observe_swap(data.as_deref().unwrap_or_default());
            }
            if let Some(items)=data{state.items=items}
        }
        pool.done.notify_all();
    }).map_err(|_|{c.since=None;IO})?;
    Ok(())
}
pub(super) fn get(bin:&Path,wait:bool)->Result<(Vec<V>,bool,bool)>{
    read(&LOCAL,bin,if wait{MAX}else{Duration::ZERO})
}
fn read(pool:&Pool,bin:&Path,wait:Duration)->Result<(Vec<V>,bool,bool)>{
    let mut c=pool.state.lock().map_err(|_|IO)?;
    if !wait.is_zero(){
        if let Some(at)=c.since{
            c=pool.done.wait_timeout_while(c,wait.min(MAX.saturating_sub(at.elapsed())),|v|v.since.is_some())
                .map_err(|_|IO)?.0;
        }
    }
    if c.bin.as_deref()!=Some(bin){return Err(CONFLICT)}
    let late=c.since.is_some_and(|at|at.elapsed()>=MAX);
    Ok((c.items.clone(),c.since.is_some()&&!late,c.failed||late))
}

// Listing cannot authorize login.
pub(super) fn listing(bin:&Path)->Result<(Vec<V>,bool,bool)>{
    let c=LOCAL.state.lock().map_err(|_|IO)?;
    let local=c.bin.as_deref()==Some(bin)&&(c.since.is_some()||
        !c.failed&&c.last.is_some_and(|v|v.elapsed()<Duration::from_secs(90)));
    drop(c);
    if !local{begin(bin,None)?}
    read(if local{&LOCAL}else{&LIST},bin,Duration::from_millis(850))
}

use super::*;
use std::sync::LazyLock;
const MAX:Duration=Duration::from_secs(20);
#[derive(Default)]
pub(super) struct Cache{
    pub items:Vec<V>,pub since:Option<Instant>,pub failed:bool,
    bin:Option<PathBuf>,last:Option<Instant>
}
static STATE:LazyLock<Mutex<Cache>>=LazyLock::new(Default::default);
static DONE:Condvar=Condvar::new();
pub(super) fn start(bin:&Path,force:bool,target:Option<String>)->Result<()>{
    let mut c=STATE.lock().map_err(|_|IO)?;
    if c.since.is_some(){
        return if target.is_some()||c.bin.as_deref()!=Some(bin){Err(CONFLICT)}else{Ok(())}
    }
    if c.bin.as_deref()!=Some(bin){*c=Cache{bin:Some(bin.to_owned()),..Default::default()}}
    if target.is_none()&&c.last.is_some_and(|v|v.elapsed()<Duration::from_secs(
        if force{1}else if c.failed{15}else{90})){return Ok(())}
    let path=bin.to_owned();
    crate::projects::options::login::observe(&[]);
    c.since=Some(Instant::now());
    std::thread::Builder::new().name("agy-accounts".into()).spawn(move||{
        let data=std::panic::catch_unwind(||executable::run(&path,force,target.as_deref())).ok().flatten();
        if let Ok(mut state)=STATE.lock(){
            state.since=None;
            state.last=Some(Instant::now());
            state.failed=data.is_none();
            crate::projects::options::login::observe(data.as_deref().unwrap_or_default());
            crate::projects::options::observe_swap(data.as_deref().unwrap_or_default());
            if let Some(items)=data{state.items=items}
        }
        DONE.notify_all();
    }).map_err(|_|{c.since=None;IO})?;
    Ok(())
}
pub(super) fn get(bin:&Path,wait:bool)->Result<(Vec<V>,bool,bool)>{
    let mut c=STATE.lock().map_err(|_|IO)?;
    if wait{
        if let Some(at)=c.since{
            c=DONE.wait_timeout_while(c,MAX.saturating_sub(at.elapsed()),|v|v.since.is_some())
                .map_err(|_|IO)?.0;
        }
    }
    if c.bin.as_deref()!=Some(bin){return Err(CONFLICT)}
    let late=c.since.is_some_and(|at|at.elapsed()>=MAX);
    Ok((c.items.clone(),c.since.is_some()&&!late,c.failed||late))
}

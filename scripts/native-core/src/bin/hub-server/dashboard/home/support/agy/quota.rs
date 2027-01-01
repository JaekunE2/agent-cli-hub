use super::*;
mod display;
#[derive(Default)]
struct Task{start:Option<Instant>,last:Option<(Instant,bool)>}
static TASK:Mutex<Task>=Mutex::new(Task{start:None,last:None});
static DONE:Condvar=Condvar::new();
const LIMIT:Duration=Duration::from_secs(18);

fn refresh(force:bool)->Result<(bool,bool)>{
    let mut state=TASK.lock().map_err(|_|IO)?;
    let window=if force{1}else{30};
    if state.start.is_none()&&!state.last.is_some_and(|(at,_)|at.elapsed()<Duration::from_secs(window)){
        state.start=Some(Instant::now());
        // One fixed read-only CLI invocation per refresh, shared across open clients.
        if std::thread::Builder::new().name("agy-usage".into()).spawn(||{
            let ok=std::panic::catch_unwind(probe::refresh).ok().flatten().is_some();
            if let Ok(mut s)=TASK.lock(){
                s.start=None;
                s.last=Some((Instant::now(),ok));
            }
            DONE.notify_all();
        }).is_err(){state.start=None;return Err(IO)}
    }
    if force{
        if let Some(at)=state.start{
            state=DONE.wait_timeout_while(state,LIMIT.saturating_sub(at.elapsed()),|s|s.start.is_some()).map_err(|_|IO)?.0;
        }
    }
    Ok(match state.start{
        Some(at)=>(at.elapsed()<LIMIT,at.elapsed()>=LIMIT),
        None=>(false,state.last.is_some_and(|(_,ok)|!ok))
    })
}
pub(super) fn show(force:bool,relay:bool)->Result<V>{
    let force=force&&!relay;
    let now=Instant::now();
    let bin=if relay{None}else{swap::start(force)};
    let mut data=policy::load(CACHE).ok_or(IO)?;
    let (active,error)=if !relay&&(force||display::stale(&data)){refresh(force)?}else{(false,false)};
    if !active&&!relay{data=policy::load(CACHE).ok_or(IO)?}
    let quota=display::quota(&data,relay);
    let mut response=json!({"ok":!(force&&error),"quota":quota,"stale":display::stale(&data),
        "refreshing":active,"elapsedMs":now.elapsed().as_millis(),"cached":!force,
        "swapAvailable":false,"swapAccounts":[],"swapRefreshing":false});
    if error{
        response[if force{"error"}else{"lastError"}]=json!("Antigravity 한도를 갱신하지 못했습니다. CLI 로그인과 연결 상태를 확인하세요.");
    }
    if relay{swap::relay_view(&mut response,&data)}else{swap::view(&mut response,bin,force)}
    Ok(response)
}

pub(super) fn groups(item:&V)->V{display::quota(item,true)["groups"].take()}

pub(super) fn matches(data:&V,item:&V)->bool{
    item["active"]==true&&email(text(&data["account"])).is_some_and(|id|item["email"]==id)
        &&!display::stale(data)&&rows(&data["groups"]).len()>rows(&item["groups"]).len()
}

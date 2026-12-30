use super::*;
use std::sync::{Arc,Mutex,atomic::{AtomicU8,Ordering::SeqCst}};

static ACTIVE:Mutex<Vec<Ticket>>=Mutex::new(Vec::new());
struct Ticket{app:String,id:String,signal:Arc<AtomicU8>}
pub(super) struct Lease{signal:Arc<AtomicU8>}

pub(in crate::store) fn busy()->bool{
    ACTIVE.lock().map_or(true,|v|!v.is_empty())
}
impl Lease{
    // Reserve under the package write lock so that shutdown cannot race a launch.
    pub fn enter(app:&str,id:&str)->Result<Self,Fail>{
        let mut list=ACTIVE.lock().map_err(|_|unavailable())?;
        if list.iter().any(|r|r.app==app){return Err(conflict())}
        if list.len()>=8{return Err(fail(Code::TOO_MANY_REQUESTS,"동시 실행 중인 앱이 많습니다."))}
        let signal=Arc::new(AtomicU8::new(0));
        list.push(Ticket{app:app.into(),id:id.into(),signal:signal.clone()});
        Ok(Self{signal})
    }
    pub fn cancelled(&self)->bool{self.signal.load(SeqCst)==1}
    // The cancellation boundary ends before committing output or handing a prompt to a CLI.
    pub fn seal(&self)->bool{self.signal.compare_exchange(0,2,SeqCst,SeqCst).is_ok()}
}
impl Drop for Lease{
    fn drop(&mut self){
        if let Ok(mut v)=ACTIVE.lock(){v.retain(|t|!Arc::ptr_eq(&self.signal,&t.signal))}
    }
}
pub(super) fn request(app:&str,expected:Option<&String>)->Reply{
    let list=ACTIVE.lock().map_err(|_|unavailable())?;
    let Some(t)=list.iter().find(|r|r.app==app)else{
        return Ok(Json(json!({"ok":true,"wasRunning":false})))
    };
    if expected.is_some_and(|s|s!=&t.id){return Err(fail(Code::CONFLICT,"실행 중인 작업이 변경됐습니다."))}
    let accepted=t.signal.compare_exchange(0,1,SeqCst,SeqCst)!=Err(2);
    Ok(Json(json!({"ok":true,"wasRunning":accepted,"runId":t.id})))
}

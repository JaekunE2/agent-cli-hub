use super::*;
use std::sync::Mutex;

// Only one app can change the installed plugin tree at a time. Never block a worker thread waiting for setup.
#[derive(PartialEq)]
enum State{Idle,Writing,Exporting(u8),Stopping}
static STATE:Mutex<State>=Mutex::new(State::Idle);
pub(crate) fn busy()->bool{
    !STATE.lock().is_ok_and(|s|*s==State::Idle&&!action::busy())
}
pub(crate) fn stop()->bool{
    let Ok(mut s)=STATE.lock()else{return false};
    if *s!=State::Idle||action::busy(){return false}
    *s=State::Stopping;
    true
}
pub(crate) fn reopen(){
    if let Ok(mut s)=STATE.lock(){if *s==State::Stopping{*s=State::Idle}}
}
pub(in crate::store) struct Write;
impl Write{
    pub fn enter()->Result<Self,Fail>{
        let mut s=STATE.lock().map_err(|_|unavailable())?;
        if *s!=State::Idle{return Err(fail(Code::CONFLICT,"다른 앱 작업 또는 허브 종료가 진행 중입니다."))}
        *s=State::Writing;
        Ok(Self)
    }
}
impl Drop for Write{
    fn drop(&mut self){if let Ok(mut s)=STATE.lock(){*s=State::Idle}}
}

pub(in crate::store) struct Export;
impl Export{
    pub fn enter()->Result<Self,Fail>{
        let mut s=STATE.lock().map_err(|_|unavailable())?;
        *s=match *s{
            State::Idle=>State::Exporting(1),
            State::Exporting(1)=>State::Exporting(2),
            _=>return Err(fail(Code::CONFLICT,"앱 변경 또는 내보내기가 진행 중입니다."))
        };
        Ok(Self)
    }
}
impl Drop for Export{
    fn drop(&mut self){
        if let Ok(mut s)=STATE.lock(){
            *s=if *s==State::Exporting(2){State::Exporting(1)}else{State::Idle};
        }
    }
}

pub(super) fn check(old:&V,sources:&V,pkg:&Package,auto:bool)->Result<(),Fail>{
    let store=disk::snapshot("apps.json")?.1;
    if store["sources"]!=*sources{return Err(conflict())}
    let mut same=rows(&store["apps"]).iter().filter(|a|a["id"]==pkg.app["id"]||matches(a,text(&pkg.source["key"])));
    if same.next()!=old.as_object().map(|_|old)||same.next().is_some(){return Err(conflict())}
    if auto{super::auto::policy(old,&pkg.source)?}
    Ok(())
}

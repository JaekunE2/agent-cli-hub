use crate::Hub;
use std::sync::{Mutex,LazyLock,atomic::Ordering::SeqCst};
use std::collections::BTreeMap;
use serde_json::{Value,json};

type Jobs=BTreeMap<&'static str,usize>;
static JOBS:LazyLock<Mutex<Jobs>>=LazyLock::new(Default::default);
pub(crate) struct Lease(&'static str);

impl Drop for Lease{
    fn drop(&mut self){
        let mut jobs=JOBS.lock().unwrap_or_else(|e|e.into_inner());
        if let Some(n)=jobs.get_mut(self.0){
            *n-=1;
            if *n==0{jobs.remove(self.0);}
        }
    }
}
// Take the lease before spawning. It belongs to the work, even if the HTTP client leaves.
pub(crate) fn begin(h:&Hub,label:&'static str)->Option<Lease>{
    let mut jobs=JOBS.lock().ok()?;
    if h.stopping.load(SeqCst){return None}
    *jobs.entry(label).or_default()+=1;
    Some(Lease(label))
}
pub(crate) fn report(info:&Value)->Value{
    let mut jobs=JOBS.lock().map(|v|v.clone()).unwrap_or_else(|_|Jobs::from([("상태 확인",1)]));
    let terms=info["terms"].as_array();
    if terms.is_none(){jobs.insert("터미널 연결 확인",1);}
    if crate::store::package::busy(){jobs.insert("앱 작업",1);}
    for t in terms.into_iter().flatten(){
        if t["exited"].is_null()&&t["meta"]["queuedChat"].as_array()
            .is_some_and(|rows|rows.iter().any(|v|v["sending"]==true)){
            *jobs.entry("터미널 전송").or_default()+=1;
        }
    }
    let mut v=json!({"safeToRestart":jobs.is_empty(),"terms":terms.map_or(0,Vec::len),"atRisk":[],
        "blockers":jobs.iter().map(|(label,n)|json!({"label":label,"count":n})).collect::<Vec<_>>(),
        "note":"서버만 재시작하면 터미널 호스트와 실행 중인 세션은 유지됩니다."});
    if !jobs.is_empty(){
        let reasons=jobs.iter().map(|(label,n)|format!("{label} {n}건")).collect::<Vec<_>>().join(", ");
        v["error"]=json!(format!("진행 중인 작업이 끝난 뒤 재시작하세요. {reasons}"));
    }
    v
}

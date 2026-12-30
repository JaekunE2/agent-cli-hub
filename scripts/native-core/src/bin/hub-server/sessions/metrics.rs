use super::*;
use std::time::{Duration,Instant};
#[cfg(windows)] pub(crate) mod windows;
#[cfg(windows)] mod collect;
#[cfg(windows)] mod cpu;
#[cfg(windows)] pub(crate) mod children;
#[cfg(windows)] pub(crate) mod orphan;
pub(crate) async fn cpu(State(h):State<Hub>,headers:HeaderMap)->Reply{
    if !super::local(&headers){return (Code::FORBIDDEN,Json(json!({"error":"허브 PC에서 측정하세요."})))}
    #[cfg(windows)]
    if let Some(body)=cpu::sample(&h).await{return (Code::OK,Json(body))}
    #[cfg(not(windows))] let _=h;
    (Code::SERVICE_UNAVAILABLE,Json(json!({"error":"CPU 측정을 사용할 수 없습니다."})))
}

pub(crate) fn owned_pids(pid:u32)->Option<HashSet<u32>>{
    #[cfg(windows)]{
        let graph=windows::processes()?;
        let mut queue=vec![pid];
        let mut found=HashSet::new();
        while let Some(id)=queue.pop(){
            if found.insert(id){
                if let Some(ids)=graph.get(&id){queue.extend_from_slice(ids)}
            }
        }
        Some(found)
    }
    #[cfg(not(windows))] {let _=pid;None}
}
pub(crate) fn memory()->Option<(u64,u64)>{
    #[cfg(windows)]{windows::memory()}
    #[cfg(not(windows))]{None}
}
struct Reading{born:u64,cpu:u64,ram:u64,disk:u64}
#[derive(Default)]
struct Sample{
    at:Option<Instant>,readings:HashMap<u32,Reading>,body:V,
}
static CACHE:std::sync::LazyLock<tokio::sync::Mutex<Sample>>=std::sync::LazyLock::new(Default::default);

pub(crate) async fn local(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Reply{
    if !super::local(&headers){return (Code::FORBIDDEN,Json(json!({"error":DENIED.1})))}
    let (code,Json(mut body))=sample(h,q.get("force").is_some_and(|v|v=="1")).await;
    if code==Code::OK{body["canRemoveDriver"]=json!(true);}
    (code,Json(body))
}
pub(crate) async fn read(h:Hub,force:bool)->Reply{
    let (code,Json(mut body))=sample(h,force).await;
    if code==Code::OK{body["canRemoveDriver"]=json!(false);}
    if let Some(map)=body["byGroup"].as_object_mut(){
        for row in map.values_mut().filter_map(V::as_object_mut){
            for key in ["netListenPorts","topProcs","remoteHosts"]{row.remove(key);}
        }
    }
    (code,Json(body))
}
pub(crate) async fn remove_driver(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !super::local(&headers){
        return (Code::FORBIDDEN,Json(json!({"error":"로컬 허브에서만 종료할 수 있습니다."})))
    }
    let fail=||(Code::CONFLICT,Json(json!({"error":"종료 조건을 확인하지 못했습니다. 목록을 다시 확인하세요."})));
    let Some(pid)=b["pid"].as_u64().and_then(|v|u32::try_from(v).ok()).filter(|&v|v>0)else{return fail()};
    let Some(born)=b["born"].as_u64().filter(|&v|v>0)else{return fail()};
    let (code,Json(body))=sample(h,true).await;
    if code!=Code::OK{return fail()}
    let present=body["summary"]["orphanDrivers"].as_array().is_some_and(|rows|{
        rows.iter().any(|d|d["pid"].as_u64()==Some(u64::from(pid))&&d["born"].as_u64()==Some(born))
    });
    if !present{return fail()}
    #[cfg(windows)]
    let removed=tokio::task::spawn_blocking(move||orphan::remove(pid,born)).await.unwrap_or(false);
    #[cfg(not(windows))]
    let removed=false;
    if removed{(Code::OK,Json(json!({"ok":true})))}else{fail()}
}
async fn sample(h:Hub,force:bool)->Reply{
    let mut cache=CACHE.lock().await;
    let ttl=if force{1}else{5};
    if cache.at.is_some_and(|v|v.elapsed()<Duration::from_secs(ttl)){
        return (Code::OK,Json(cache.body.clone()))
    }
    #[cfg(windows)]
    if let Ok((terms,_))=h.host.display(&h.auth.token).await{
        let prior=std::mem::take(&mut *cache);
        if let Ok(Some(sample))=tokio::task::spawn_blocking(move||collect::run(terms,prior,h.host.pid)).await{
            *cache=sample;
            return (Code::OK,Json(cache.body.clone()))
        }
    }
    (Code::SERVICE_UNAVAILABLE,Json(json!({"ok":false,"error":"그룹별 사용량을 가져오지 못했습니다."})))
}

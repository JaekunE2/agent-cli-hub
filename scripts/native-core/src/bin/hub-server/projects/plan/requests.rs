use super::*;
use std::{sync::LazyLock,time::{Instant,Duration}};
mod dispatch;
struct Job{digest:String,result:Option<V>,until:Option<Instant>}
static JOBS:LazyLock<Mutex<HashMap<String,Job>>>=LazyLock::new(Default::default);
fn busy()->Reply{fail(StatusCode::SERVICE_UNAVAILABLE,"처리 중인 요청이 많습니다. 잠시 후 다시 시도하세요.")}
pub(crate) async fn post(h:Hub,path:&str,q:Params,b:V,device:Option<&str>)->Reply{
    let remote=device.is_some();
    let Some(id)=q.get("receipt")else{
        if q.contains_key("lookup"){return bad()}
        return dispatch::run(h,path,b,remote).await
    };
    if id.len()!=32||!id.bytes().all(|x|x.is_ascii_digit()||matches!(x,b'a'..=b'f')){return bad()}
    let key=crate::schedule::storage::digest(json!([device,path,id]).to_string().as_bytes());
    let digest=crate::schedule::storage::digest(b.to_string().as_bytes());
    let lookup=q.contains_key("lookup");
    let Some(work_guard)=crate::activity::begin(&h,"원격 요청")else{return busy()};
    let pending=(StatusCode::ACCEPTED,Json(json!({"done":false})));
    {
        let Ok(mut jobs)=JOBS.lock()else{return busy()};
        jobs.retain(|_,v|v.until.is_none_or(|t|t>Instant::now()));
        if let Some(job)=jobs.get(&key){
            if !lookup&&job.digest!=digest{return fail(StatusCode::CONFLICT,"다른 요청에 사용한 번호입니다.")}
            return job.result.clone().map(ok).unwrap_or(pending)
        }
        if lookup{return fail(StatusCode::NOT_FOUND,"요청 기록이 없습니다. 프로젝트 상태를 확인하세요.")}
        if jobs.len()>=128||jobs.values().filter(|v|v.until.is_none()).count()>=16||*h.stop.borrow(){return busy()}
        jobs.insert(key.clone(),Job{digest,result:None,until:None});
    }
    let path=path.to_owned();
    tokio::spawn(async move{
        let _lease=work_guard;
        let result=tokio::spawn(async move{dispatch::run(h,&path,b,remote).await}).await;
        let (status,Json(v))=result.unwrap_or_else(|_|fail(StatusCode::INTERNAL_SERVER_ERROR,"요청 결과를 확인할 수 없습니다."));
        let value=json!({"done":true,"status":status.as_u16(),"result":v});
        let until=Instant::now()+Duration::from_secs(300);
        if let Ok(mut jobs)=JOBS.lock(){
            if let Some(j)=jobs.get_mut(&key){j.result=Some(value);j.until=Some(until);}
        }
        drop(_lease);
        tokio::time::sleep_until(until.into()).await;
        if let Ok(mut jobs)=JOBS.lock(){
            if jobs.get(&key).is_some_and(|v|v.until==Some(until)){jobs.remove(&key);}
        }
    });
    pending
}

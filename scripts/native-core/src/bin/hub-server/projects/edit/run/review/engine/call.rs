use super::*;
use std::sync::atomic::AtomicBool;
pub(in crate::projects::edit::run::review) async fn ask(h:Hub,t:&V,body:String)->Output{
    if body.encode_utf16().count()>32_000{return Err(conflict("검토 범위가 큽니다. 작업을 작은 단위로 나누세요."))}
    with_schema(h,t,body,prompt::schema()).await
}
pub(in crate::projects::edit::run::review) async fn with_schema(h:Hub,t:&V,body:String,schema:V)->Output{
    let stop=AtomicBool::new(false);
    if t["agent"]=="local"{
        crate::projects::plan::local_api::plan(t,body,schema,&stop).await.map_err(|err|{
            if matches!(text(&(err.1).0["code"]),"MODEL_UNAVAILABLE"|"MODEL_RATE_LIMIT"){err}
            else{conflict("등록한 모델의 검토 응답을 확인하세요.")}
        })
    }else{
        static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(2);
        let permit=LIMIT.acquire().await.map_err(|_|deny(IO))?;
        let target=t.clone();
        let response=spawn_blocking(move||provider::run(&target,&body,schema,h.port,&stop,120))
            .await.map_err(|_|deny(IO))?;
        drop(permit);
        response
    }
}

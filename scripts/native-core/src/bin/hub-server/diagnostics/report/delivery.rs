use super::*;
use std::{collections::HashMap,sync::Mutex,time::Instant};

// A repeated request must not create a second issue while the first response is pending or lost.
static RECENT:LazyLock<Mutex<HashMap<String,Instant>>>=LazyLock::new(Default::default);
pub(super) fn claim(id:&str)->bool{
    let Ok(mut recent)=RECENT.lock()else{return false};
    recent.retain(|_,at|at.elapsed()<Duration::from_secs(900));
    if recent.len()>=128||recent.contains_key(id){return false}
    recent.insert(id.into(),Instant::now());
    true
}

pub(super) async fn stage(headers:&HeaderMap,title:&str,note:&str,bytes:usize,images:usize,publish:bool)->Value{
    let summary=if note.is_empty(){format!("진단 리포트 {bytes} B · 이미지 {images}개")}else{note.to_owned()};
    let (a,b)=(title.to_owned(),note.to_owned());
    let mut out=tokio::task::spawn_blocking(move||stage_chbook_report(&a,&b,bytes,images)).await
        .unwrap_or_else(|_|json!({"staged":false,"error":"CHBook 초안 저장에 실패했습니다."}));
    if publish&&out["staged"]==true{
        match crate::relay::board::activity::report(headers,title,&summary).await{
            Some(id)=>{
                out["posted"]=true.into();
                out["postId"]=id;
            }
            None=>{
                out["posted"]=false.into();
                out["error"]="초안만 저장했습니다. CHBook 연결과 등록 결과를 확인하세요.".into();
            }
        }
    }
    out
}

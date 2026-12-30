use super::*;
use std::sync::Mutex;
use crate::sessions;
pub(crate) async fn run(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !sessions::local(&headers){return error(StatusCode::FORBIDDEN,"동작 검증은 허브 PC에서 실행하세요.")}
    if b.to_string().len()>4096||!b.as_object().is_some_and(|m|m.keys().all(|k|
        matches!(k.as_str(),"project"|"task"|"taskScope"|"path"|"behavior"|"previousId")))||
        !b["project"].is_string()||!b["task"].is_string(){return invalid()}
    execute(h,b,vec![]).await
}
pub(super) async fn execute(h:Hub,b:V,terms:Vec<V>)->Reply{
    tokio::task::spawn_blocking(move||{
        static SLOTS:[Mutex<()>;64]=[const{Mutex::new(())};64];
        let (root,scope)=match request::lookup(&b,&terms){Ok(x)=>x,Err(e)=>return e};
        let digest=crate::schedule::storage::digest(root.to_string_lossy().to_lowercase().as_bytes());
        let slot=usize::from_str_radix(&digest[..2],16).unwrap()%SLOTS.len();
        let Ok(_guard)=SLOTS[slot].try_lock()else{
            return error(StatusCode::CONFLICT,"이 작업 폴더에서 검증이 이미 진행 중입니다.")
        };
        match request::perform(&h,&b,root,scope,&terms){
            Ok(out)=>{
                if b["project"].is_string(){crate::events::publish(&h.bus,"projects",&json!({"projectId":b["project"]}));}
                else{crate::events::publish(&h.bus,"overview",&json!({}));}
                (StatusCode::OK,Json(out))
            }
            Err(e)=>e
        }
    }).await.unwrap_or_else(|_|failed())
}

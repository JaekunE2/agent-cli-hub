use super::*;
use crate::sessions::{self,disk::File};
mod schema;
mod stats;
mod scope;
pub(in crate::projects) use scope::{task_role,instruction,allowed};
const FILE:&str="data/project-harness.json";
fn error()->Reply{fail(StatusCode::CONFLICT,"역할 설정이 변경되었거나 올바르지 않습니다. 다시 열어 확인하세요.")}
fn load()->Option<(File,V)>{
    let file=File::open(FILE).ok()?;
    let old=file.read().ok()?.unwrap_or_else(||json!({}));
    let data=schema::merge(&schema::DEFAULT,&old)?;
    Some((file,data))
}
pub(in crate::projects) fn role(id:&str)->Option<V>{
    let (_,v)=load()?;
    v["roles"].get(id).cloned()
}
pub(super) fn routes()->Router<Hub>{
    Router::new().route("/api/projects/harness",get(|State(h),headers|handle(h,headers,None))
        .post(|State(h),headers,Json(b)|handle(h,headers,Some(b))))
}
async fn handle(h:Hub,headers:HeaderMap,b:Option<V>)->Reply{
    if !sessions::local(&headers){return deny()}
    tokio::task::spawn_blocking(move||{
        let Some((file,old))=load()else{return error()};
        let mut result=json!({"ok":true});
        let mut data=if let Some(body)=b{
            let mut next=if body["action"]=="reset"{schema::DEFAULT.clone()}else{
                let Some(v)=schema::merge(&old,&body)else{return bad()};
                v
            };
            if let Some(n)=body.get("updatedAt"){
                if n!=&old["updatedAt"]{return error()}
            }
            next["updatedAt"]=json!(crate::usage::millis());
            if crate::redaction::clean(&next.to_string(),&h.auth.token)!=next.to_string(){return bad()}
            let Ok(_lock)=sessions::WRITE.write()else{return error()};
            if file.save(&next).is_err(){return error()}
            crate::events::publish(&h.bus,"projects",&json!({}));
            next
        }else{
            result["stats"]=stats::summarize();
            old
        };
        if crate::redaction::clean(&data.to_string(),&h.auth.token)!=data.to_string(){return error()}
        result["harness"]=data.take();
        ok(result)
    }).await.unwrap_or_else(|_|error())
}

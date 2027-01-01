use super::*;
mod plan;
pub(super) const EXPIRED:Fail=(Code::CONFLICT,"승인 기한이 지나 실행하지 않았습니다. 변경 내용을 다시 확인하세요.");
const STALE:Fail=(Code::CONFLICT,"승인 뒤 파일이나 대화가 바뀌었거나 원본을 보관할 수 없어 변경을 중단했습니다.");
pub(super) const DECLINED:Fail=(Code::FORBIDDEN,"파일 변경을 승인하지 않아 원본을 유지했습니다.");
pub(super) const UNSAFE:Fail=(Code::BAD_REQUEST,"작업 폴더의 경로와 변경 내용을 확인하세요. 텍스트 파일은 짧은 변경 단위로 요청하세요.");

fn valid(job:&Arc<Job>,doc:&V,server:&V,key:&str)->bool{
    job.interactive&&!job.remote()&&!*job.cancel().borrow()&&doc["status"]=="working"&&
        rows(&doc["messages"]).last().is_some_and(|m|notice::ordinary(doc,m))&&
        config::edit_scope(doc,server).is_some_and(|scope|doc[key]==scope)&&
        runtime::active(text(&doc["id"])).ok().flatten().is_some_and(|active|Arc::ptr_eq(&active,job))
}

pub(super) fn eligible(job:&Arc<Job>,doc:&V,server:&V,key:&str)->bool{
    doc[key].is_string()&&valid(job,doc,server,key)
}

pub(super) fn run(job:&Arc<Job>,shutdown:watch::Receiver<bool>,token:String,name:String,args:V)->Result<V>{
    let doc=job.context()?;
    let plan=plan::prepare(&doc,&token,&name,args)?;
    let mut first_expiry=None;
    for title in plan.titles{
        let end=job.approve_action(&title,"이 변경만 승인",&token,&shutdown)?.ok_or(DECLINED)?;
        first_expiry.get_or_insert(end);
    }
    let _guard=verify(job,&doc,&shutdown,"editScope")?;
    if first_expiry.is_none_or(|end|std::time::Instant::now()>=end){return Err(EXPIRED)}
    let results=crate::code::review::apply(&plan.changes);
    let count=match results{
        Ok(mut rows)=>{
            let count=rows.len();
            let receipt=if count==1{rows.pop().ok_or(STALE)?}else{V::Array(rows)};
            job.applied(&name,receipt)?;
            count
        },
        Err(pending)=>{
            if !pending.is_empty(){
                job.applied(&name,V::Array(pending))?;
                return Err((Code::CONFLICT,"일부 변경을 되돌리지 못했습니다. 대화의 파일 기록을 확인하세요."))
            }
            return Err(STALE)
        }
    };
    Ok(json!({"ok":true,"applied":true,"files":count}))
}

pub(super) fn verify(job:&Arc<Job>,doc:&V,shutdown:&watch::Receiver<bool>,key:&str)
    ->Result<std::sync::MutexGuard<'static,()>>{
    let _lock=settings::WRITE.lock().map_err(|_|IO)?;
    let (_,saved)=disk::visible(text(&doc["id"]))?;
    let servers=registry::servers()?;
    let server=servers.iter().find(|s|s["id"]==doc["serverId"]).ok_or(STALE)?;
    if *shutdown.borrow() || !valid(job,&saved,server,key) ||
        ["settingsRevision","messages",key,"cwd","serverId","account"].iter().any(|k|saved[*k]!=doc[*k]){
        return Err(STALE)
    }
    Ok(_lock)
}

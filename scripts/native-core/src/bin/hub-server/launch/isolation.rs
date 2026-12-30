use super::*;
mod ticket;
pub(crate) use ticket::Ticket;
pub(crate) async fn branch(h:&Hub,cwd:String)->Result<Ticket,Reply>{
    let (work,ok)=spawn_blocking(move||{
        let work=ticket::create(&cwd)?;
        let valid=work.tracked();
        Some((work,valid))
    }).await.ok().flatten().ok_or_else(failed)?;
    if ok{return Ok(work)}
    let name=work.branch.clone();
    if work.rollback(h).await.is_none(){
        let mut e=error("ISOLATION_PRESERVED","원본 변경 복사 상태를 확인할 수 없어 격리 폴더를 보존했습니다.");
        e.1.0["isolatedBranch"]=name.into();
        return Err(e)
    }
    Err(failed())
}
mod source;
pub(super) use source::select;
fn failed()->Reply{
    error("ISOLATION_UNAVAILABLE","커밋이 있는 원본 Git 작업 폴더를 선택하세요. 연결된 워크트리나 누락된 하위 폴더에서는 격리할 수 없습니다.")
}
pub(super) async fn start(h:&Hub,mut body:V,origin:Option<V>)->ResultV{
    let Some(source)=origin else{return host::start(h,body).await};
    let cwd=text(&body["cwd"]).to_owned();
    let (work,valid)=spawn_blocking(move||{
        let t=ticket::create(&cwd)?;
        let ok=t.valid();
        Some((t,ok))
    }).await.ok().flatten().ok_or_else(failed)?;
    body["cwd"]=json!(work.cwd);
    body["meta"]["cwd"]=body["cwd"].clone();
    body["meta"]["isolatedBranch"]=work.branch.clone().into();
    if !source.is_null(){body["meta"]["isolationSource"]=source}
    let result=if valid{host::start(h,body).await}else{Err(failed())};
    match result{
        Ok(t)if t["isolatedBranch"]==work.branch=>Ok(t),
        Ok(t)=>{
            // A replay can return an older PTY. Reconcile only our own unused branch.
            if t["existing"]==true&&t["cwd"]!=json!(work.cwd){let _=work.rollback(h).await;}
            Ok(t)
        }
        Err((status,Json(mut e)))=>{
            let name=work.branch.clone();
            if e["delivery"]!="not-sent"||work.rollback(h).await.is_none(){
                e["isolatedBranch"]=name.into();
                e["error"]=json!(format!("{} · 격리 작업 폴더를 보존했습니다.",text(&e["error"])));
            }
            Err((status,Json(e)))
        }
    }
}

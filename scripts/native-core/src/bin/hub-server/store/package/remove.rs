use super::*;
use crate::{archive::file,library::files};
use std::fs;
mod owned;
mod moves;
mod database;
mod plan;

pub async fn remove(h:HeaderMap,axum::extract::Path(id):axum::extract::Path<String>,Query(q):Query<Params>)->Reply{
    local(&h)?;
    spawn_blocking(move||run(&id,&q)).await.map_err(|_|unavailable())?.map(Json)
}

fn idle(app:&V)->Result<(),Fail>{
    backup::idle(app,app).map_err(|_|fail(Code::CONFLICT,"실행 중이거나 상태를 확인할 수 없는 앱은 제거할 수 없습니다."))
}
fn run(id:&str,q:&Params)->Result<V,Fail>{
    let _guard=guard::Write::enter()?;
    if id.is_empty(){return Err(invalid())}
    let store=disk::snapshot("apps.json")?.1;
    let mut apps=rows(&store["apps"]).iter().filter(|a|a["id"]==id);
    let app=apps.next().ok_or_else(||fail(Code::NOT_FOUND,"등록되지 않은 앱입니다."))?;
    if apps.next().is_some(){return Err(conflict())}
    idle(app)?;
    let hub=std::env::current_dir().map_err(|_|unavailable())?;
    let mut plan=plan::prepare(&hub,&store,app,q)?;
    let mut txn=moves::Moves::new(hub.join("data"));
    let commit=database::commit(&hub,&store,app,||{
        for (path,name) in &plan.items{txn.stage(path,name)?}
        Ok(())
    });
    if let Err(err)=commit{
        if !txn.restore(){return Err(fail(Code::CONFLICT,"원래 위치에 다른 파일이 있어 복원하지 못했습니다. data/.removed- 보관 폴더를 확인하세요."))}
        return Err(err)
    }
    let (removed,data,complete)=txn.finish();
    plan.result["removedFiles"]=json!(removed);
    plan.result["purgedData"]=json!(data);
    plan.result["purgedOutputs"]=json!(complete&&plan.result["purgedOutputs"]==true);
    if !complete{
        plan.result["warning"]=json!("앱 등록은 해제했으나 일부 삭제 대상이 data/.removed- 보관 폴더에 남았습니다.");
    }
    Ok(plan.result)
}

use super::*;
use axum::extract::Path as Id;
mod form;
mod input;
mod values;

enum Change {New,Import,Edit(String)}
fn bad(msg:&str)->Fail{fail(Code::BAD_REQUEST,msg)}
fn duplicate()->Fail{fail(Code::CONFLICT,"이미 등록된 앱이거나 다른 작업이 변경했습니다.")}
pub async fn create(h:HeaderMap,Json(b):Json<V>)->Reply{change(h,b,Change::New).await}
pub async fn import(h:HeaderMap,Id(id):Id<String>,Json(b):Json<V>)->Reply{
    if id!="import"{return Err(fail(Code::METHOD_NOT_ALLOWED,"지원하지 않는 앱 요청입니다."))}
    change(h,b,Change::Import).await
}
pub async fn edit(h:HeaderMap,Id(id):Id<String>,Json(b):Json<V>)->Reply{change(h,b,Change::Edit(id)).await}

async fn change(h:HeaderMap,b:V,mode:Change)->Reply{
    local(&h)?;
    spawn_blocking(move||{
        let (id,raw)=input::read(b,&mode)?;
        let _guard=writer()?;
        let current=disk::snapshot("apps.json")?.1;
        let mut same=rows(&current["apps"]).iter().filter(|a|a["id"]==id);
        let old=same.next().unwrap_or(&V::Null);
        if same.next().is_some(){return Err(duplicate())}
        match mode{
            Change::New if !old.is_null()=>return Err(duplicate()),
            Change::Import if !old.is_null()&&(!old["storeSource"].is_null()||old["cwd"]!=raw["cwd"])=>return Err(duplicate()),
            Change::Edit(_) if old.is_null()=>return Err(fail(Code::NOT_FOUND,"등록되지 않은 앱입니다.")),
            _=>{}
        }
        let app=form::normalize(&id,&raw,old,&mode)?;
        let runs=disk::snapshot("app-runs.json")?.1;
        if rows(&runs[&id]).iter().any(|r|r["status"]=="running"){
            return Err(fail(Code::CONFLICT,"실행 중인 작업이 끝난 후 저장하세요."))
        }
        let save=||disk::write("apps.json",|db|{
            let all=db["apps"].as_array_mut().ok_or_else(unavailable)?;
            match all.iter_mut().find(|a|a["id"]==id){
                Some(a) if *a==*old=>*a=app.clone(),
                None if old.is_null()=>all.push(app.clone()),
                _=>return Err(duplicate())
            }
            Ok(())
        }).map(|_|());
        let restart=package::plugin::save_settings(old,&app,save)?;
        Ok(Json(json!({"ok":true,"app":apps::public(&app,&runs),"restartRequired":restart})))
    }).await.map_err(|_|unavailable())?
}

use super::*;

// Keep the installed plugin configuration and the registry in sync on a settings edit.
pub(in crate::store) fn save_settings(old:&V,app:&V,commit:impl FnOnce()->Result<(),Fail>)->Result<bool,Fail>{
    if old["storeSource"].is_null()||text(&old["hubPlugin"]).is_empty()||old["env"]==app["env"]{
        commit()?;
        return Ok(false)
    }
    let (_,id)=plugin(old)?.ok_or_else(conflict)?;
    let hub=std::env::current_dir().map_err(|_|unavailable())?;
    let path=hub.join("local/plugins").join(id);
    if !owned(&path,text(&app["id"])){return Err(conflict())}
    let file=path.join("settings.json");
    let prior=disk::read(&file,1024*1024).ok_or_else(conflict)?;
    let next=candidate::settings(&hub,app)?;
    if disk::parse(&prior)!=disk::parse(&candidate::settings(&hub,old)?){return Err(conflict())}
    files::edit(&file,&next,&prior).map_err(|_|conflict())?;
    if let Err(e)=commit(){
        files::edit(&file,&prior,&next).map_err(|_|fail(Code::CONFLICT,"저장 도중 플러그인 설정이 변경돼 복구하지 못했습니다."))?;
        return Err(e)
    }
    Ok(true)
}

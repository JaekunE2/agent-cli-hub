use super::*;
pub(in crate::projects::compare) fn apply(h:&Hub,scope:&Scope,v:&V,row:&V,data:&Input,terms:&[V])->Checked<V>{
    let _pin=crate::git_review::integration_lock().ok_or_else(stale)?;

    let (file,run)=record::load(scope,false)?;
    if run!=*v||*h.stop.borrow(){return Err(stale())}
    fresh(scope,v)?;
    check::prepared(scope,row,data)?;
    let (_,db)=edit::transaction::open().map_err(|_|stale())?;
    let mut task=scope.card.clone();
    if scope.chat.is_null(){
        let normalized=crate::projects::store::decode(&db).ok_or_else(stale)?;
        let board=normalized.iter().find(|p|p["id"]==scope.project).ok_or_else(stale)?;
        if !rows(&board["tasks"]).contains(&task)||edit::run::chat_folder(board,&task).as_deref()!=Some(Path::new(&scope.cwd))||
            ["archivedAt","pausedAt"].iter().any(|k|board[*k].as_u64().unwrap_or(0)>0){
            return Err(err(StatusCode::CONFLICT,"후보를 검증하는 동안 카드의 작업 범위나 상태가 변경되었습니다."))
        }
        edit::run::approved::verify(&db,board,&task,&scope.cwd)?;
    }
    task["writePaths"]=row["files"].clone();
    let folder=json!({"id":scope.project,"cwd":scope.cwd});
    edit::run::writer::check(&db,&folder,&task,terms)?;
    let tip=render(v,data,&row["edits"],true)?;
    if row["commit"]!=tip||*h.stop.borrow(){return Err(stale())}
    let dir=workspace(v);
    let branch=s(&v["base"]["branch"]);
    if !repository::clean(dir)||repository::guard(dir,parent(v)).as_deref()!=Some(branch){return Err(stale())}
    let _board=crate::sessions::WRITE.write().map_err(|_|unavailable())?;
    if edit::transaction::open().map_err(|_|stale())?.1!=db{return Err(stale())}
    git(dir,&["-c","merge.autostash=false","-c","submodule.recurse=false","-c","core.hooksPath=NUL",
        "merge","--ff-only","--no-autostash","--no-overwrite-ignore","--no-edit","--no-stat",&tip]).ok_or_else(stale)?;
    if repository::guard(dir,&tip).as_deref()!=Some(branch){return Err(stale())}
    drop(_board);
    let mut result=run;
    result["applied"]=row["id"].clone();
    file.save(&result).map_err(|_|err(StatusCode::CONFLICT,"Git에 적용됐으나 기록 저장에 실패했습니다. 현재 커밋을 확인하세요."))?;
    Ok(result)
}

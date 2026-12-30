use super::*;
pub(super) fn draft(dir:&str,s:&scope::Scope,q:&V)->Result<V>{
    let v=changes::snapshot(dir,s,Some(""))?;
    guard::matches(&v,q)?;
    let staged=!rows(&v,"staged").is_empty();
    let keys=if staged{&["staged"][..]}else{&["unstaged","untracked"][..]};
    let items=keys.iter().flat_map(|k|rows(&v,k)).filter(|r|r["protected"]!=true).collect::<Vec<_>>();
    let mut names=vec![];
    for item in &items{
        let name=text(&item["path"]).rsplit('/').next().unwrap_or("");
        if !names.contains(&name){names.push(name)}
        if names.len()==3{break}
    }
    let kind=if items.iter().any(|r|r["status"]=="?"||r["status"]=="A"){"feat"}else{"chore"};
    let extra=if items.len()>3{format!(" 외 {}개",items.len()-3)}else{String::new()};
    let message=if names.is_empty(){String::new()}else{format!("{kind}: update {}{extra}",names.join(", "))};
    Ok(json!({"ok":true,"message":message,"root":s.label(dir),"scope":if staged{"staged"}else{"working"}}))
}
pub(super) fn verify(view:&V,q:&V,all:bool)->Result<()>{
    let msg=text(&q["message"]).trim();
    if msg.is_empty()||msg.len()>16384||msg.contains('\0'){
        return Err((StatusCode::BAD_REQUEST,"커밋 메시지의 내용과 길이를 확인하세요."))
    }
    let current=rows(view,"staged");
    if all{
        if !current.is_empty()||!q["expectedStaged"].is_null(){return Err(CHANGED)}
    }else{
        let shown=rows(q,"expectedStaged");
        if current.is_empty()||current.len()!=shown.len()||!current.iter().all(|r|shown.contains(&r["path"])){
            return Err(CHANGED)
        }
    }
    Ok(())
}

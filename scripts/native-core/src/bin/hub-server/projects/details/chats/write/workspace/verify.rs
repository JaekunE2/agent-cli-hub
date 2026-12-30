use super::*;
pub(super) fn available((pid,tid):&Context,link:&V,t:&V)->Checked<()>{
    if live::read(pid,tid).is_some()||t["nativeLaunch"].is_object()||
        link["subChatReceipts"][tid].as_object().is_some_and(|map|map.values().any(pending))||
        rows(&link["subChats"][tid]).iter().any(|c|rows(&c["messages"]).iter().any(|m|pending(&m["turn"]))){
        return Err(conflict())
    }
    Ok(())
}
pub(super) fn source(p:&V,t:&V)->Checked<PathBuf>{
    if !text(&t["version"]).is_empty()&&!rows(&p["versions"]).iter().any(|v|v["number"]==t["version"]){
        return Err(conflict())
    }
    if !text(&t["worktreePath"]).is_empty()&&crate::projects::plan::worktree_identity(p,t).is_none(){
        return Err(conflict())
    }
    chat_folder(p,t).filter(|d|d.parent().is_some()&&files::directory(d).unwrap_or(false)).ok_or_else(conflict)
}
pub(in crate::projects::details::chats::write) fn folder(p:&V,t:&V,c:&V)->Checked<PathBuf>{
    let iso=&c["isolation"];
    let target=source(p,t)?;
    let path=files::absolute(text(&iso["workspace"])).map_err(|_|conflict())?;
    let cwd=files::absolute(text(&c["cwd"])).map_err(|_|conflict())?;
    if iso["closed"]==true||!chat::managed(p,&path)||!cwd.starts_with(&path)||!files::directory(&cwd).unwrap_or(false)||
        iso.get("taskId").is_some_and(|v|*v!=t["id"])||
        iso.get("source").is_some_and(|v|v.as_str()!=target.to_str())||
        iso.get("version").is_some_and(|v|text(v)!=text(&t["version"])){return Err(conflict())}
    if iso["kind"]=="copy"{
        if path!=cwd{return Err(conflict())}
    }else if !legacy::pair(&target,iso){return Err(conflict())}
    Ok(cwd)
}
pub(super) fn unchanged(ctx:&Context,list:&mut V,p:&V,t:&V,old:&V,c:&V)->Checked<usize>{
    available(ctx,list,t)?;
    if p!=old{return Err(conflict())}
    rows(&list["subChats"][&ctx.1]).iter().position(|v|v==c).ok_or_else(conflict)
}

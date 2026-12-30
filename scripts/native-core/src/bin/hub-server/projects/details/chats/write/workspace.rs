use super::*;
use crate::{library::files,projects::{edit::{transaction,run::{chat_folder,review::integrate}},plan::snapshot::chat}};
use std::path::{Path,PathBuf};
mod branch;
mod verify;
mod legacy;
mod change;
type Response=Checked<(V,Option<Run>)>;
type Context=(String,String);
pub(super) use verify::folder;
pub(super) fn actions(b:&V)->bool{
    b["closeWorkspace"]==true||b["previewBranch"]==true||b["applyBranch"]==true
}
pub(super) fn request(ctx:&Context,b:&V,method:&str,token:&str,terms:&[V])->Response{
    let create=b["branchFrom"]["isolated"]==true;
    if !create&&!actions(b){
        return save::commit(ctx,false,b,|p,t,l|edit::apply(p,t,l,b,method,token))
    }
    let count=["closeWorkspace","previewBranch","applyBranch"].iter().filter(|k|b[**k]==true).count();
    if method!="POST"||count+usize::from(b["branchFrom"].is_object())!=1||b.get("requestId").is_some()||
        b["prompt"].is_string()||b["confirmTurn"].is_string(){return Err(invalid())}
    let (pid,tid)=ctx;
    let (_,data)=transaction::open().map_err(|_|failed())?;
    let p=rows(&data["projects"]).iter().find(|r|r["id"]==*pid).ok_or_else(missing)?;
    let t=rows(&p["tasks"]).iter().find(|r|r["id"]==*tid).ok_or_else(missing)?;
    let link=&data["links"][pid];
    let c=rows(&link["subChats"][tid]).iter().find(|r|r["id"]==b["chatId"]).ok_or_else(missing)?;
    if links::hidden(&data["hidden"]).ok_or_else(failed)?.contains(text(&c["sessionId"])){return Err(missing())}
    verify::available(ctx,link,t)?;
    if create{return branch::stage(ctx,b,p,t,c)}
    change::run(ctx,b,p,t,c,terms)
}

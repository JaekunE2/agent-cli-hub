use super::*;
use std::sync::{RwLock,RwLockWriteGuard};
mod index;
mod branch;
pub(super) mod backup;
mod edit;
mod range;
mod message;
pub(super) mod guard;
const BUSY:Failure=(StatusCode::CONFLICT,"다른 Git 작업이 진행 중입니다. 잠시 후 다시 시도하세요.");
const CHANGED:Failure=(StatusCode::CONFLICT,"검토한 변경 내용이 달라졌습니다. 새로고침 후 다시 확인하세요.");
static PINS:RwLock<()>=RwLock::new(());
pub(super) fn lock()->Result<RwLockWriteGuard<'static,()>>{PINS.try_write().map_err(|_|BUSY)}
fn rows<'a>(v:&'a V,k:&str)->&'a [V]{v[k].as_array().map_or(&[],Vec::as_slice)}
pub(super) fn apply(h:&Hub,op:&str,q:&V,remote:bool,terms:&[V])->Result<V>{
    if matches!(op,"checkpoint"|"checkpoint/restore"|"revert-file"){return backup::run(h,op,q,remote,terms)}
    if op=="session"{return branch::apply(h,q,remote,terms)}
    if matches!(op,"worktree/remove"|"worktree/prune-safe"){return trees::remove::run(h,q,remote,terms,op)}
    let _pin=PINS.try_read().map_err(|_|BUSY)?;
    let s=scope::Scope::resolve(q,remote,terms)?;
    let dir=root(&directory(&s.cwd)?)?;
    guard::bound(&s,q,&dir,terms,op!="commit-message")?;
    if op=="commit-message"{return message::draft(&dir,&s,q)}
    if op=="range"{return range::apply(h,&dir,&s,q)}
    if op=="push"{return publish::send(h,&dir,&s,q)}
    let mut index=index::Index::reserve(&dir)?;
    let all=op=="stage"&&q["all"]==true||op=="commit"&&q["stageAll"]==true;
    let only=if all{None}else if op=="stage"{Some(text(&q["file"]))}else{Some("")};
    let view=changes::snapshot(&dir,&s,only)?;
    guard::matches(&view,q)?;
    if all&&(!view["review"]["all"].is_string()||view["review"]["all"]!=q["review"]["all"]){return Err(CHANGED)}
    let mut out=json!({"ok":true,"root":s.label(&dir)});
    if op=="commit"{
        if view["review"]["canCommit"]!=true{return Err(DENIED)}
        message::verify(&view,q,all)?;
    }
    if all||matches!(op,"stage"|"unstage"){
        edit::stage(&index,&view,q,all,op=="unstage")?;
        out["all"]=json!(all);
        if !all{out["file"]=q["file"].clone()}
    }
    guard::refresh(h,&s,&dir,q)?;
    let latest=changes::snapshot(&dir,&s,only)?;
    guard::matches(&latest,q)?;
    if all&&latest["review"]["all"]!=view["review"]["all"]{return Err(CHANGED)}
    if op=="commit"{
        if all{edit::complete(&index)?}
        out["hash"]=json!(index.commit(text(&q["message"]).trim())?);
    }else if !all&&op=="stage"{
        edit::file(&latest,q,false)?;
    }
    index.publish()?;
    Ok(out)
}

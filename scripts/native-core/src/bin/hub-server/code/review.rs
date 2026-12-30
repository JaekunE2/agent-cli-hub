use super::*;
mod version;
mod snapshot;
mod candidate;
mod batch;
pub(crate) use candidate::{Candidate,Kind,open};
pub(crate) use batch::apply;
pub(crate) use version::identity;

pub(super) fn matches(path:&Path,stamp:&str,link:bool)->bool{
    !stamp.is_empty()&&snapshot::get(path).is_some_and(|v|v.seal==stamp&&(v.kind==Kind::Link)==link)
}
pub(super) fn undo_created(root:&Root,file:&File,q:&V)->Result<V>{
    let changed=||fail(Code::CONFLICT,"생성 후 파일이 바뀌어 휴지통으로 이동하지 않았습니다.");
    if root.remote{return Err(denied())}
    let state=snapshot::get(&file.full).ok_or_else(changed)?;
    if !matches!(state.kind,Kind::Text|Kind::Folder)||state.seal!=q["id"]||digest(state.text.as_bytes())!=q["expectedHash"]{
        return Err(changed())
    }
    operation::reviewed_trash(root,file,&state.seal,false)
}

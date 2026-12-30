use super::*;

#[derive(Clone,Copy,PartialEq)]
pub(crate) enum Kind{Text,New,Folder,Link}

pub(crate) struct Candidate{
    pub(super) root:Root,
    pub(super) file:File,
    pub(super) version:snapshot::Snapshot,
    pub(super) parent:(u64,u64),
}

pub(crate) fn open(cwd:&str,relative:&str)->Option<Candidate>{
    let root=path::root(&json!({"cwd":cwd}),false,&[]).ok()?;
    let file=root.reviewed(relative).ok()?;
    path::visible(&file.full).ok()?;
    let full=file.full.to_str()?.replace('\\',"/");
    if file.rel!=relative||full.contains('~')||full.split('/').any(|part|part.starts_with('.'))||
        !crate::git_review::code_allowed(&full){return None}
    let parent=snapshot::id(file.full.parent()?)?;
    let version=snapshot::get(&file.full)?;
    Some(Candidate{root,file,version,parent})
}

impl Candidate{
    pub(crate) fn source(&self)->&str{&self.version.text}
    pub(crate) fn kind(&self)->Kind{self.version.kind}
}

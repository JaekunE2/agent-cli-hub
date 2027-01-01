use super::*;
use crate::{library::files,structured::sandbox::acl::AclBoundary};
use std::{collections::BTreeMap,path::Component};

pub(super) type Inputs=BTreeMap<String,Vec<u8>>;

// Only stage plain text files named by discrete relative arguments. No recursive workspace copy.
pub(super) fn collect(cwd:&Path,args:&[&str],token:&str)->Result<Inputs>{
    let roots=[cwd.to_str().ok_or(INVALID)?.to_owned()];
    let boundary=AclBoundary::new(true,vec![cwd.to_owned()],None);
    let mut files=Inputs::new();
    let mut remaining=2*1024*1024;
    for arg in args{
        let p=Path::new(*arg);
        if p.is_absolute()||p.components().any(|c|matches!(c,Component::ParentDir|Component::Prefix(_))){
            return Err(INVALID)
        }
        if p.has_root()||arg.starts_with('-')||arg.is_empty()||*arg=="."{continue}
        let (path,rel)=workspace::path::resolve(&roots,arg)?;
        if !path.try_exists().map_err(|_|INVALID)?{continue}
        if !boundary.is_path_allowed(&path){return Err(INVALID)}
        if files.contains_key(&rel){continue}
        let buf=files::read(&path,remaining.min(1024*1024)).map_err(|_|INVALID)?.ok_or(INVALID)?;
        let body=std::str::from_utf8(&buf).map_err(|_|INVALID)?;
        if body.contains('\0')||crate::redaction::clean(body,token)!=body{return Err(INVALID)}
        remaining-=buf.len();
        files.insert(rel,buf);
    }
    Ok(files)
}

#[test]
fn only_named_visible_workspace_text_is_staged(){
    let tmp=tempfile::tempdir().unwrap();
    let root=tmp.path();
    for name in ["allowed.txt","other.txt",".env"]{
        std::fs::write(root.join(name),"example").unwrap();
    }
    assert_eq!(collect(root,&["allowed.txt","allowed.txt","--help"],"").unwrap().len(),1);
    assert!(collect(root,&["../other.txt"],"").is_err());
    assert!(collect(root,&[".env"],"").is_err());
}

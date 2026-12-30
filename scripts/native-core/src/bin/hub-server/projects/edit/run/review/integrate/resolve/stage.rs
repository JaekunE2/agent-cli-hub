use super::*;
use std::{io::{Read,Seek,Write},process::Stdio,path::Path};
pub(in crate::projects) struct Stage<'a>{dir:&'a str,store:String,tmp:tempfile::TempDir,publish:bool}
impl<'a> Stage<'a>{
    pub(in crate::projects) fn new(dir:&'a str,publish:bool)->Option<Self>{
        let driver=crate::projects::git_command(dir)?.args(["config","--name-only","--get-regexp",r"^merge\..*\.driver$"])
            .stdout(Stdio::null()).status().ok()?;
        if driver.code()!=Some(1){return None}
        let raw=git(dir,&["rev-parse","--path-format=absolute","--git-path","objects"])?;
        let store=raw.trim_end();
        if store.contains(['\n','\r','"'])||!Path::new(store).is_absolute()||std::env::split_paths(store).count()!=1{return None}
        let tmp=tempfile::Builder::new().prefix("hub-merge-").tempdir().ok()?;
        Some(Self{dir,store:store.into(),tmp,publish})
    }
    fn run(&self,args:&[&str],input:Option<&str>,merge:bool)->Option<(String,i32)>{
        let mut cmd=crate::projects::git_command(self.dir)?;
        cmd.args(["--literal-pathspecs","--no-replace-objects","-c","core.fsmonitor=false","-c","core.hooksPath=NUL",
            "-c","merge.conflictStyle=diff3","-c","merge.renormalize=false","-c","core.splitIndex=false","-c","core.sparseCheckout=false"])
            .env("GIT_INDEX_FILE",self.tmp.path().join("index"));
        if !self.publish{cmd.env("GIT_OBJECT_DIRECTORY",self.tmp.path()).env("GIT_ALTERNATE_OBJECT_DIRECTORIES",&self.store);}
        if let Some(s)=input{
            let mut f=tempfile::tempfile().ok()?;
            f.write_all(s.as_bytes()).ok()?;
            f.rewind().ok()?;
            cmd.stdin(f);
        }
        let mut child=cmd.args(args).stdout(Stdio::piped()).spawn().ok()?;
        let mut out=vec![];
        let read=child.stdout.take()?.take(1048577).read_to_end(&mut out);
        let code=child.wait().ok()?.code()?;
        if read.ok()?>1048576||!(code==0||code==1&&merge){return None}
        Some((String::from_utf8(out).ok()?,code))
    }
    pub(in crate::projects) fn call(&self,args:&[&str])->Option<String>{Some(self.run(args,None,false)?.0)}
    pub(in crate::projects) fn blob(&self,s:&str)->Option<String>{Some(self.run(&["hash-object","-w","--stdin"],Some(s),false)?.0.trim().into())}
    pub(in crate::projects) fn candidate_commit(&self,s:&str)->Option<String>{
        let out=self.run(&["hash-object","-w","-t","commit","--stdin"],Some(s),false)?;
        Some(out.0.trim().into())
    }
    pub(super) fn merge(&self,l:&str,r:&str)->Option<(String,Vec<String>)>{
        let (out,code)=self.run(&["merge-tree","--write-tree","--name-only","--no-messages","-z",l,r],None,true)?;
        let (tree,names)=out.split_once('\0')?;
        let names:Vec<_>=names.split('\0').filter(|s|!s.is_empty()).map(String::from).collect();
        if !repository::commit(tree)||(code==0)!=names.is_empty(){return None}
        Some((tree.into(),names))
    }
}

use super::*;
use std::{path::Path,process::Stdio};
// Assemble disjoint siblings using a disposable index. Preview writes no objects to the repository.
pub(super) fn compose(dir:&str,plan:&V,publish:bool)->Option<String>{
    let objects=git(dir,&["rev-parse","--path-format=absolute","--git-path","objects"])?;
    let store=objects.trim_end();
    if store.contains(['\n','\r','"'])||!Path::new(store).is_absolute()||std::env::split_paths(store).count()!=1{return None}
    let tmp=tempfile::Builder::new().prefix("hub-integration-").tempdir().ok()?;
    let call=|args:&[&str]|->Option<String>{
        let mut cmd=crate::projects::git_command(dir)?;
        cmd.args(["--no-replace-objects","-c","core.fsmonitor=false","-c","core.splitIndex=false",
            "-c","core.sparseCheckout=false","-c","core.hooksPath=NUL"])
            .env("GIT_INDEX_FILE",tmp.path().join("index"));
        if !publish{cmd.env("GIT_OBJECT_DIRECTORY",tmp.path()).env("GIT_ALTERNATE_OBJECT_DIRECTORIES",store);}
        let out=cmd.args(args).stdout(Stdio::piped()).output().ok()?;
        if !out.status.success(){return None}
        Some(String::from_utf8(out.stdout).ok()?.trim_end().to_owned())
    };
    let base=text(&plan["head"]);
    let mut tip=text(&plan["commit"]).to_owned();
    call(&["read-tree",&tip])?;
    for t in rows(&plan["batch"]).iter().skip(1){
        call(&["read-tree","-i","-m","--aggressive",base,&tip,text(&t["mergeCommit"])])?;
        tip=call(&["write-tree"])?;
        if !repository::commit(&tip){return None}
    }
    call(&["diff-tree","--check","--no-ext-diff","--no-textconv","-r",base,&tip,"--"])?;
    Some(tip)
}

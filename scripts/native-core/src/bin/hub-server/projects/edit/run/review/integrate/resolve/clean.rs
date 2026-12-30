use super::*;
// A diverged branch may merge cleanly. Keep all preview objects private until consent.
pub(in super::super) fn preview(dir:&str,t:&V,v:&mut V)->Option<()>{
    let stage=Stage::new(dir,false)?;
    let (tree,conflicts)=stage.merge(text(&v["head"]),text(&v["commit"]))?;
    v["conflicts"]=json!(conflicts.len());
    if !conflicts.is_empty(){return None}
    let data=summary(&stage,text(&v["head"]),&tree,t)?;
    for k in ["tree","fileCount","files"]{v[k]=data[k].clone()}
    Some(())
}
pub(super) fn summary(stage:&Stage,base:&str,tree:&str,t:&V)->Option<V>{
    if !repository::commit(tree){return None}
    stage.call(&["diff-tree","--check","--no-ext-diff","--no-textconv","-r",base,tree,"--"])?;
    let data=stage.call(&["diff","--no-ext-diff","--no-textconv","--no-renames","--name-only","-z",base,tree,"--"])?;
    let files=paths::names(&data,t)?;
    Some(json!({"tree":tree,"files":files.iter().take(8).collect::<Vec<_>>(),"fileCount":files.len()}))
}
pub(in super::super) fn publish(dir:&str,t:&V,v:&V)->Option<String>{
    let stage=Stage::new(dir,true)?;
    let (tree,names)=stage.merge(text(&v["head"]),text(&v["commit"]))?;
    if !names.is_empty()||v["tree"]!=tree{return None}
    summary(&stage,text(&v["head"]),&tree,t)?;
    commit(dir,v,&tree,"Integrate reviewed project task")
}
pub(super) fn commit(dir:&str,v:&V,tree:&str,msg:&str)->Option<String>{
    let oid=git(dir,&["-c","commit.gpgSign=false","commit-tree",tree,
        "-p",text(&v["head"]),"-p",text(&v["commit"]),"-m",msg])?;
    repository::commit(oid.trim()).then(||oid.trim().into())
}

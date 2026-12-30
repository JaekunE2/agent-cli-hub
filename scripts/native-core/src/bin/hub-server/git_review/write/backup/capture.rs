use super::*;
pub(super) fn paths(idx:&Index,args:&[&str],paths:&[&str])->Result<()>{
    let mut block=args.to_vec();
    let mut len=0;
    for &name in paths{
        if !valid_file(name)||!stats::allowed(name){return Err(DENIED)}
        if len+name.len()>13000{
            idx.run(&block)?;
            block.truncate(args.len());
            len=0;
        }
        len+=name.len()+3;block.push(name)
    }
    if len>0{idx.run(&block)?;}
    Ok(())
}
pub(super) fn tree(idx:&Index,v:&V)->Result<(String,usize)>{
    build(idx,v,false)
}
fn build(idx:&Index,v:&V,anonymous:bool)->Result<(String,usize)>{
    // The scratch index is an exact copy of the reviewed index. Only apply the working tree delta.
    let mut set=std::collections::BTreeSet::new();
    for row in rows(v,"unstaged").iter().chain(rows(v,"untracked")){
        let n=text(&row["path"]);
        if !stats::allowed(n){continue}
        if row["protected"]==true||!row["seal"].is_string(){return Err(DENIED)}
        for name in [n,text(&row["from"])].into_iter().filter(|v|!v.is_empty()){set.insert(name);}
    }
    let args:&[&str]=if anonymous{&["-c","core.hooksPath=/dev/null","add","-A","--"]}else{&["add","-A","--"]};
    paths(idx,args,&set.iter().copied().collect::<Vec<_>>())?;
    for item in rows(v,"staged"){set.insert(text(&item["path"]));}
    let tree=idx.run(&["write-tree"])?.trim().to_string();
    if !oid(&tree){return Err(FAILED)}
    Ok((tree,set.len()))
}
pub(in crate::git_review) fn anonymous(d:&str,v:&V)->Result<String>{
    let scratch=Index::scratch(d)?;
    build(&scratch,v,true).map(|(tree,_)|tree)
}
pub(in crate::git_review) fn saved(d:&str,id:&V)->Result<String>{catalog::tree(d,id)}
pub(super) fn commit(idx:&Index,tree:&str,parent:&str,label:&str)->Result<String>{
    let mut args=vec!["-c","user.name=Agent CLI Hub","-c","user.email=hub@localhost","-c","commit.gpgSign=false","commit-tree",tree];
    if !parent.is_empty(){args.extend(["-p",parent])}
    let msg=format!("hub-checkpoint: {label}");
    args.extend(["-m",&msg]);
    let id=idx.run(&args)?.trim().to_owned();
    oid(&id).then_some(id).ok_or(FAILED)
}

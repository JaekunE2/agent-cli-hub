use super::*;
pub(super) mod status;
mod patch;
mod bundle;
pub(super) use bundle::bundle;
mod stamp;
pub(super) fn seal(root:&str,s:&scope::Scope,v:&mut V)->Result<()>{stamp::apply(root,s,v,None)}
pub(super) use patch::diff;
pub(super) fn snapshot(root:&str,s:&scope::Scope,only:Option<&str>)->Result<V>{
    parse(root,s,only,&git(root,monitor::STATUS)?)
}
fn parse(root:&str,s:&scope::Scope,only:Option<&str>,raw:&str)->Result<V>{
    let mut result=status::parse(raw,s.remote)?;
    result["root"]=json!(s.label(root));
    stamp::apply(root,s,&mut result,only)?;
    Ok(result)
}
pub(super) fn review(root:&str,s:&scope::Scope,q:&V)->Result<V>{
    let raw=git(root,monitor::STATUS)?;
    monitor::watch(root,&raw);
    if q["summary"]=="1"{
        let mut result=status::parse(&raw,s.remote)?;
        for item in result["staged"].as_array_mut().ok_or(FAILED)?{item.as_object_mut().ok_or(FAILED)?.remove("index");}
        result["root"]=json!(s.label(root));
        return Ok(result)
    }
    let read_only=s.owner.is_empty()&&text(&q["id"]).is_empty();
    let mut result=parse(root,s,read_only.then_some(""),&raw)?;
    result["branchHistory"]=json!(true);
    result["branchOps"]=json!(!s.owner.is_empty()&&(!s.remote||session::same(Path::new(&s.cwd),Path::new(root))));
    result["ranges"]=json!(!read_only);
    result["lazyTabs"]=json!("changes");
    result["readOnly"]=json!(read_only);
    result["canEdit"]=json!(!read_only&&(!s.remote||Path::new(root)==Path::new(&s.cwd)));
    if !read_only{publish::attach(root,&mut result,s.remote)}
    for k in ["staged","unstaged","untracked"]{
        let items=result[k].as_array_mut().ok_or(FAILED)?;
        if items.is_empty(){continue}
        if k=="untracked"{if read_only{stats::fresh(root,items)}continue}
        let mut args=vec!["diff","--no-ext-diff","--no-textconv","--numstat","-z"];
        if k=="staged"{args.push("--cached")}
        args.push("--");
        if let Ok(raw)=git(root,&args){stats::attach(items,&raw)}
    }
    if let Some(base)=q["rows"].as_str(){
        let name=format!("git:{}:files:{}",s.remote,s.label(root));
        crate::desktop::rows::fields(&name,&mut result,base,vec!["staged".into(),"unstaged".into(),"untracked".into()]);
    }
    Ok(result)
}

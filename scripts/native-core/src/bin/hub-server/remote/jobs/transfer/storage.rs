use super::*;
mod copy;
mod protocol;
pub(crate) fn remote(root:&str,path:&str)->Result<String>{
    let root=root.trim_end_matches('/');
    if !registry::validate::dir(root)||!root.starts_with('/'){return Err(REJECT)}
    if path.is_empty(){return Ok(root.to_owned())}
    let p=path.replace('\\',"/");
    let (drive,tail)=p.split_once(":/").ok_or(REJECT)?;
    let tail=tail.trim_end_matches('/');
    if drive.len()!=1||!drive.bytes().all(|b|b.is_ascii_alphabetic())||!name(tail){return Err(REJECT)}
    Ok(format!("{root}/{}/{tail}",drive.to_ascii_uppercase()))
}
pub(crate) fn apply(b:&V)->Result<V>{
    let s=servers::find(text(&b["host"]))?;
    registry::validate::server(&s)?;
    let cfg=servers::config()?;
    let delta=b["delta"]==true;
    let base=if delta{
        s["slurm"]["stageRoot"].as_str().or(s["workdir"].as_str()).unwrap_or("/tmp/ccd-stage").to_owned()
    }else{
        cfg["nasMirror"].as_str().map(str::to_owned)
            .or_else(||s["workdir"].as_str().filter(|v|!v.is_empty()).map(|v|format!("{v}/mirror"))).ok_or(REJECT)?
    };
    let path=text(&b["path"]);
    let work=remote(&base,path)?;
    let node=text(&b["node"]);
    let action=text(&b["action"]);
    if action=="where"&&!path.is_empty(){return Ok(json!({"ok":true,"path":work}))}
    if delta{
        if node.is_empty()||s["slurm"]["local"]!=true{return Err(REJECT)}
        slurm::wrap(&s,node,"true")?;
    }else if !node.is_empty(){return Err(REJECT)}
    let id=format!("g0-{}",&crate::auth::random().map_err(|_|IO)?[..12]);
    let input=json!({"id":id,"work":work,"node":node});
    match action{
        "ls"=>rpc::call(&s,protocol::LIST,&input,None),
        "stage" if delta=>copy::push(&s,b,input),
        "push" if !delta=>copy::push(&s,b,input),
        "fetch" if delta&&!path.is_empty()=>{
            let (base,name)=work.rsplit_once('/').ok_or(REJECT)?;
            retrieve(&s,&json!({"id":id,"workdir":base,"dirs":[name],"node":node,"dest":b["dest"]}))?;
            Ok(json!({"ok":true,"path":work}))
        }
        _=>Err(REJECT)
    }
}

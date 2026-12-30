use super::*;
pub(super) fn apply(p:&V,t:&V,b:&V,c:&mut V)->Checked<()>{
    let folder=if c["isolation"].is_object(){
        workspace::folder(p,t,c)?
    }else{
        let d=crate::projects::edit::run::chat_folder(p,t).filter(|d|d.is_dir()).ok_or_else(conflict)?;
        if !text(&c["cwd"]).is_empty()&&crate::library::files::absolute(text(&c["cwd"])).ok().as_ref()!=Some(&d){return Err(conflict())}
        d
    };
    let agent=[b,&*c,t,p].iter().find_map(|v|v["agent"].as_str().filter(|s|!s.is_empty())).unwrap_or("codex").to_owned();
    if c["agent"].is_string()&&c["agent"]!=agent{return Err(conflict())}
    let project=if p["agent"].is_string(){text(&p["agent"])}else{"codex"};
    for k in ["account","model","effort"]{
        let next=b[k].as_str().or_else(||c[k].as_str())
            .or_else(||(t["agent"]==agent||t["agent"].is_null()&&project==agent).then(||t[k].as_str()).flatten())
            .or_else(||(project==agent).then(||p[k].as_str()).flatten()).unwrap_or_default();
        if k=="account"&&c[k].is_string()&&c[k]!=next{return Err(conflict())}
        c[k]=json!(next);
    }
    c["agent"]=json!(agent);
    c["cwd"]=json!(folder);
    Ok(())
}

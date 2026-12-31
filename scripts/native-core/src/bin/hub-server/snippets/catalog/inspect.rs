use super::*;
mod profiles;
mod detail;
pub use detail::one;
pub use profiles::{Profile,parse};
pub fn slot(src:&Path,dest:&Path)->&'static str{
    let Some(_)=src.symlink_metadata().ok() else{return "empty"};
    if crate::settings::check(src,true).unwrap_or(false){return "conflict"}
    if src.symlink_metadata().is_ok_and(|m|m.is_file()){return "conflict"}
    if files::directory(dest).unwrap_or(false) && dest.canonicalize().is_ok_and(|d|src.canonicalize().ok()==Some(d)){
        "linked"
    }else{"otherLink"}
}
pub fn review(cli:&str,state:&mut V,mcps:&V)->R<()>{
    let profile=Profile::load(cli)?;
    let installed=crate::store::link::resolve(cli,json!([])).is_ok();
    let mut found=std::collections::HashSet::new();
    for dir in &profile.dirs{
        for n in names(dir).unwrap_or_default(){
            let path=dir.join(&n);
            if path.is_dir() && !n.starts_with('.'){found.insert(n);}
        }
    }
    let count=profile.servers.values().filter(|m|m["enabled"]!=false).count();
    let root=PathBuf::from(s(state,"vaultDir")).join("skills");
    let mut out=profile.summary(cli);
    out["installed"]=json!(installed);
    out["skillsCount"]=json!(found.len());
    out["mcpCount"]=json!(count);
    state["clis"][cli]=out;
    let harness=profile.harness_body.replace("\r\n","\n");
    for skill in state["skills"].as_array_mut().ok_or(IO)?{
        let n=s(skill,"name");
        let slots:Vec<_>=profile.dirs.iter().map(|d|slot(&d.join(n),&root.join(n))).collect();
        skill["slots"][cli]=json!(slots)
    }
    for m in state["mcps"].as_array_mut().ok_or(IO)?{
        let n=s(m,"name");
        let value=match profile.servers.get(n){
            None=>"empty",
            Some(v) if v["enabled"]==false=>"disabled",
            Some(v) if mcp::endpoint(v)==mcp::endpoint(&mcps[n])=>"configured",
            _=>"different",
        };
        m["slots"][cli]=json!([value])
    }
    for r in state["rules"].as_array_mut().ok_or(IO)?{
        let tag=format!("## [규칙: {}]\n{}",s(r,"name"),s(r,"content").trim().replace("\r\n","\n"));
        r["slots"][cli]=json!([if harness.contains(&tag){"configured"}else{"empty"}]);
    }
    Ok(())
}

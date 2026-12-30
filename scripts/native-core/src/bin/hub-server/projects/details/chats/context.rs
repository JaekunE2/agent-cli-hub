use super::*;

// Side turns get the same role, task scope, project wiki and reference list as a
// project worker. Resolve these after the pending request has been saved.
pub(crate) fn source(p:&V,t:&V,c:&V)->V{
    let mut target=pick(t,"id title detail kind role version");
    target["agent"]=c["agent"].clone();
    target["writePaths"]=t["writePaths"].clone();
    let mut owner=pick(p,"id name goal useWiki agent");
    owner["versions"]=json!(rows(&p["versions"]).iter().filter(|v|v["number"]==t["version"])
        .map(|v|pick(v,"number")).collect::<Vec<_>>());
    json!({"project":owner,"task":target,"folder":c["cwd"]})
}
pub(crate) fn references(source:&V,token:&str)->String{
    let p=&source["project"];
    let t=&source["task"];
    let rules=crate::projects::plan::harness::instruction(p,t).unwrap_or_default();
    let index=crate::projects::refs::catalog(p,text(&t["version"]),token,false);
    let wiki=crate::project_memory::references(p,t,token);
    format!("{rules}\n{index}\n{wiki}")
}
pub(crate) fn allowed(t:&V,name:&str)->bool{
    crate::projects::edit::run::review::integrate::paths::allowed(t,name)
}

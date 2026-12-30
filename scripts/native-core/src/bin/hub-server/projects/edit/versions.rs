use super::*;
pub(super) fn goal(old:&V,b:&V)->Result<V>{
    let mut out=old.clone();
    let v=out["versions"].as_array_mut().and_then(|a|a.iter_mut()
        .find(|v|v["number"]==b["editVersionGoal"])).ok_or(INVALID)?;
    let s=text(&b["versionGoal"]).trim();
    if s.is_empty()||s.encode_utf16().count()>6000{return Err(INVALID)}
    v["goal"]=json!(s);
    Ok(out)
}
pub(super) fn merge(b:&V,old:&V)->Result<V>{
    let mut items=rows(&old["versions"]).to_vec();
    let Some(v)=b.get("versions")else{return Ok(V::Array(items))};
    let mut seen=HashSet::new();
    for version in v.as_array().ok_or(INVALID)?{
        if !seen.insert(text(&version["number"])){return Err(INVALID)}
        if items.iter().any(|p|p["number"]==version["number"]){continue}
        items.push(json!({"number":version["number"],"goal":version["goal"],"createdAt":now()}));
    }
    Ok(V::Array(items))
}
pub(super) fn base(b:&V)->Option<(V,V,String)>{
    if text(&b["id"]).is_empty()||rows(&b["versions"]).is_empty(){return None}
    let data=crate::history::policy::load("data/projects.json")?;
    let projects=if data.is_array(){&*data}else{&data["projects"]};
    let p=rows(projects).iter().find(|p|p["id"]==b["id"]&&p["revision"]==b["revision"])?;
    if !rows(&b["versions"]).iter().any(|v|!rows(&p["versions"]).iter().any(|old|old["number"]==v["number"])){
        return None
    }
    let h=super::super::git::head(text(&p["cwd"])).unwrap_or_default();
    Some((p["id"].clone(),p["cwd"].clone(),h))
}
pub(super) type Base=Option<(V,V,String)>;
pub(super) fn verified(v:&V,old:&V,base:Base)->Result<V>{
    let prior=rows(&old["versions"]);
    let mut items=rows(v).to_vec();
    if items.len()<prior.len(){return Err(INVALID)}
    items[..prior.len()].clone_from_slice(prior);
    if old.is_object()&&items.len()>prior.len(){
        let (_,_,h)=base.filter(|(id,dir,_)|*id==old["id"]&&*dir==old["cwd"]).ok_or(STALE)?;
        for item in &mut items[prior.len()..]{item["baseCommit"]=json!(h)}
    }
    Ok(V::Array(items))
}

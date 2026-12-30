use super::*;
fn details(v:&V)->V{
    if !v.is_object(){return V::Null}
    let mut out=json!({});
    for field in ["tag","version","name","publishedAt","notes","updatedAt","previousVersion"]{
        if let Some(s)=v[field].as_str(){out[field]=s.into()}
    }
    if let Some(url)=v["url"].as_str().filter(|u|u.starts_with("https://github.com/")){out["url"]=url.into()}
    out
}
pub(super) fn get(v:&V,relay:bool,terms:&[V])->V{
    let local=crate::store::hub_version();
    let setting=policy(&v["policy"]).unwrap_or("ask");
    let target=&v["available"];
    let available=actions::compare_semver(text(&target["version"]),&local).is_gt();
    let pending=available&&setting!="off"&&v["skip"]!=target["version"];
    let count=terms.iter().filter(|t|t["exited"].is_null()&&t["hibernation"].is_null()).count();
    let mut out=json!({"local":{"version":local,"displayVersion":format!("v{local}")},
        "checkedAt":v["checkedAt"].as_str(),"skip":v["skip"].as_str(),"policy":setting,
        "available":available.then(||details(target)),"pending":pending,
        "progress":{"phase":"idle","active":false},"preflight":{"runningTerms":count,"ptySurvives":true},
        "capabilities":{"cachedOnly":relay,"preferences":!relay,"check":!relay,"apply":!relay,"rollback":!relay}});
    if !relay{
        out["postUpdateNote"]=details(&v["postUpdateNote"]);
        out["error"]=v["error"].as_str().into()
    }
    out
}

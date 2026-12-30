use super::*;
// The public card intentionally omits runId. Match a private, current execution before sending.
pub(super) fn context(p:&V)->Result<V>{
    let mut out=p.clone();
    if !rows(&p["tasks"]).iter().any(|t|t["stage"]=="doing"){return Ok(out)}
    let all=crate::history::policy::load("data/projects.json").ok_or_else(storage)?;
    let source=if all.is_array(){all.as_ref()}else{&all["projects"]};
    let raw=rows(source).iter().find(|r|r["id"]==p["id"]&&r["revision"]==p["revision"]).ok_or_else(busy)?;
    for (t,r) in list(&mut out["tasks"])?.iter_mut().zip(rows(&raw["tasks"])){
        if t["id"]!=r["id"]{return Err(busy())}
        if t["stage"]!="doing"||!t["lastRun"].is_object(){continue}
        let run=&r["lastRun"];
        if t["lastRun"]["termId"]!=run["termId"]||t["lastRun"]["startedAt"]!=run["startedAt"]{return Err(busy())}
        for key in ["runId","account","crashAt","resumeScope","promptDigest"]{
            t["lastRun"][key]=run[key].clone()
        }
    }
    Ok(out)
}

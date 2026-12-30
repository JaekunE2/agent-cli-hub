use super::*;
pub(super) fn add(add:&mut impl FnMut(V)){
    let Some(snapshot)=crate::projects::snapshot()else{return};
    for p in snapshot.iter(){
        let mut base=json!({"kind":"projects","id":p["id"],"title":p["name"]});
        let versions=rows(&p["versions"]);
        if !versions.iter().any(|v|v["createdAt"]==p["updatedAt"]){
            base["state"]="projectUpdated".into();
            base["at"]=p["updatedAt"].clone();
            add(base.clone())
        }
        let tasks:HashMap<_,_>=rows(&p["tasks"]).iter().filter_map(|t|Some((t["id"].as_str()?,t))).collect();
        for a in rows(&p["attempts"]){
            let Some(t)=a["taskId"].as_str().and_then(|id|tasks.get(id))else{continue};
            let state=if a["failedLaunch"]==true||a["exitCode"].as_i64().is_some_and(|x|x!=0){"failed"}
                else{a["apiState"].as_str().or_else(||a["status"].as_str()).unwrap_or(if a["exitCode"]==0{"exited"}else{"record"})};
            add(json!({"kind":"projects","id":p["id"],"title":p["name"],"action":t["title"],"task":t["id"],
                "agent":a["agent"],"version":t["version"],"state":state,"at":stamp(&a["endedAt"]).or_else(||stamp(&a["startedAt"]))}))
        }
        if versions.is_empty(){continue}
        let confirmed:HashMap<_,_>=crate::projects::plan::confirmed_versions(p).into_iter().collect();
        for v in versions{
            let Some(n)=v["number"].as_str()else{continue};
            base["version"]=n.into();base["action"]=format!("v{n}").into();
            base["at"]=v["createdAt"].clone();base["state"]="versionCreated".into();
            add(base.clone());
            if let Some(at)=confirmed.get(n){
                base["at"]=(*at).into();base["state"]="deployed".into();
                add(base.clone())
            }
        }
    }
}


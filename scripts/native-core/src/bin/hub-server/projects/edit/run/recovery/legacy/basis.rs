use super::*;
// Compatibility with the JS guard. Missing array entries serialize as null.
pub(super) fn signature(p:&V,t:&V)->String{
    let config=|v:&V|{
        let mut fields=json!([v["agent"],v["account"],v["model"],v["effort"],v["title"],v["detail"],v["after"],v["role"]]);
        if let Some(tier)=v.get("serviceTier"){fields.as_array_mut().unwrap().push(tier.clone())}
        fields
    };
    let parent=rows(&p["tasks"]).iter().find(|v|v["id"]==t["parentId"]).map(config);
    let workspace=rows(&p["versions"]).iter().find(|v|v["number"]==t["version"]&&
        !text(&v["snapshotId"]).is_empty()).map_or(text(&p["cwd"]),|v|text(&v["workspace"]));
    let data=json!([p["cwd"],p["goal"],p["decisions"],p["execution"],p["autoModel"],p["autopilot"],
        p["pausedAt"],p["archivedAt"],p["mcpFallbackAgent"],p["useWiki"],config(p),parent,config(t),
        workspace,t["parentId"],t["version"],t["worktreePath"],t["kind"],t["apiExecution"],t["aiChoice"],
        t["checks"],t["writePaths"],t["leaderTurnId"],t["autoExclude"],t["reviewPaused"],t["reviewStatus"],
        t["stage"],t["termId"],t["lastRun"]["startedAt"]]);
    digest(data.to_string().as_bytes())
}

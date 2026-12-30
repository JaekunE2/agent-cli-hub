use super::*;
mod log;
mod reference;

pub fn explicit(s: &str) -> std::collections::HashSet<String> {
    static IDS: LazyLock<regex::Regex> = LazyLock::new(||regex::Regex::new(
        r"(?i)\b(?:chat-)?[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\b").unwrap());
    IDS.find_iter(s).map(|v|v.as_str().to_ascii_lowercase()).collect()
}

pub async fn run(scope: &mut Scope,name: &str,args: V) -> Result<V> {
    if name == "hub_log" {return log::read(scope,args).await}
    let query = text(&args["query"]).trim().to_lowercase();
    if name=="hub_search" && (query.is_empty() || query.chars().count()>240) {return Err(INVALID)}
    if name=="hub_search" && !scope.remote && !scope.cwd.is_empty(){
        let q=Params::from([("q".into(),query),("cwd".into(),scope.cwd.clone())]);
        let result=search::find(q,scope.token.clone()).await?;
        let mut matches=vec![];
        for r in rows(&result["sessions"]) {
            let id=text(&r["sessionId"]);
            if text(&r["cwd"])!=scope.cwd || id==scope.id || !explicit(id).contains(id){continue}
            scope.known.insert(id.to_owned());
            let indices=rows(&r["hits"]).iter().take(5).map(|v|num(&v["i"])).collect::<Vec<_>>();
            matches.push(json!({"id":id,"agent":r["agent"],"title":r["title"],"messageIndices":indices}));
            if matches.len()==12 {break}
        }
        return Ok(json!({"ready":result["ready"],"sessions":matches}))
    }
    let (chats,hidden) = spawn_blocking(|| -> Result<_> {
        Ok((disk::list(&Params::new())?,crate::history::policy::read().ok_or(IO)?.hidden))
    }).await.map_err(|_|IO)??;
    let mut results = vec![];
    let mut sessions = V::Null;
    if !scope.remote {
        let (_,Json(recent)) = crate::history::serve(Params::from([("n".into(),"160".into())]),false,false).await;
        sessions = recent;
    }
    for row in rows(&chats["chats"]).iter().chain(rows(&sessions["sessions"])) {
        let id = row.get("sessionId").map_or(text(&row["id"]),text);
        if text(&row["cwd"]) != scope.cwd || id == scope.id || hidden.contains(id) ||
            !explicit(id).contains(id) {continue}
        let title = text(&row["title"]);
        if !query.is_empty() && !title.to_lowercase().contains(&query) {continue}
        scope.known.insert(id.to_owned());
        results.push(json!({"id":id,"agent":row["agent"],"title":title.chars().take(140).collect::<String>()}));
        if results.len()==12 {break}
    }
    Ok(if name=="hub_search" {json!({"ready":true,"sessions":results})} else {json!(results)})
}

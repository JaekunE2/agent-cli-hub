use super::*;
pub(super) async fn list(headers:HeaderMap,q:Params)->Result<V>{
    check(&headers)?;
    let mut dates=source::days().await?;
    let n=q.get("n").and_then(|s|s.parse::<usize>().ok()).unwrap_or(60).clamp(1,366);
    task(move||{
        let dir=paths::dir("summaries")?;
        if paths::exists(&dir)?{
            for f in std::fs::read_dir(&dir).map_err(|_|IO)?.take(8000).flatten(){
                let name=f.file_name();
                let Some(d)=name.to_str().and_then(|s|s.strip_suffix(".md"))else{continue};
                if paths::date(d).is_ok()&&crate::history::files::plain(&f.path()).is_some_and(|m|m.is_file()){
                    dates.insert(d.to_owned());
                }
            }
        }
        let cfg=cfg()?;
        let state=job::history()?;
        let mut days=vec![];
        for d in dates.into_iter().rev().take(n){
            let summary=crate::history::files::plain(&dir.join(format!("{d}.md"))).is_some_and(|m|m.is_file());
            let r=&state[&d];
            let run=if r.is_object(){json!({"at":r["at"],"status":r["status"],"error":r["error"]})}else{V::Null};
            days.push(json!({"date":d,"summary":summary,"run":run}));
        }
        let stt=if cfg["pipeline"]["command"].is_array(){"pipeline"}
            else{cfg["stt"]["type"].as_str().unwrap_or("faster-whisper")};
        Ok(json!({"days":days,"source":cfg["source"]["type"],"stt":stt,"schedule":cfg["schedule"]["at"]}))
    }).await
}

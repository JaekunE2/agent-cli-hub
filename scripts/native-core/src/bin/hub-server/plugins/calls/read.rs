use super::*;
mod overview;

pub(super) async fn days(headers:HeaderMap,Query(q):Query<Params>)->Response{
    render(overview::list(headers,q).await)
}
pub(super) async fn day(State(h):State<Hub>,headers:HeaderMap,Query(q):Query<Params>)->Response{
    render(async{
        check(&headers)?;
        let d=paths::day(&q)?;
        let records=source::recordings(&d).await?;
        task(move||{
            let sum=paths::dir("summaries")?.join(format!("{d}.md"));
            let logs=paths::dir("logs")?.join(format!("{d}.log"));
            let log=paths::body(&logs,1024*1024)?.map(|s|{
                let mut lines=s.lines().rev().take(40).collect::<Vec<_>>();
                lines.reverse();
                lines.join("\n")
            });
            let summary=paths::body(&sum,4*1024*1024)?;
            let c=cfg()?;
            Ok(json!({"canRun":h.port==7777,"pipeline":c["pipeline"]["command"].is_array(),
                "provider":c["summary"]["via"].as_str().unwrap_or("llm"),
                "share":c["output"]["drive"].is_string(),"date":d,"recordings":records,"summary":summary,"log":log,"run":job::history()?[&d]}))
        }).await
    }.await)
}
pub(super) async fn transcript(headers:HeaderMap,Query(q):Query<Params>)->Response{
    let json=q.get("json").is_some_and(|s|s=="1");
    let result=task(move||{
        check(&headers)?;
        let dir=paths::dir("transcripts")?.join(paths::day(&q)?);
        let name=paths::leaf(q.get("name").ok_or(BAD)?)?;
        let choices=if name.ends_with(".txt"){vec![name.to_owned()]}else if paths::audio(name){
            vec![format!("{name}.txt"),format!("{}.txt",name.rsplit_once('.').ok_or(BAD)?.0)]
        }else{return Err(BAD)};
        for f in choices{
            if let Some(content)=paths::body(&dir.join(f),4*1024*1024)?{return Ok(content)}
        }
        Err(UNKNOWN)
    }).await;
    match result{
        Ok(body) if json=>render(Ok(json!({"text":body}))),
        Ok(body)=>([("cache-control","no-store"),("content-type","text/plain; charset=utf-8"),
            ("x-content-type-options","nosniff")],body).into_response(),
        Err(e)=>render(Err(e))
    }
}

use super::*;

pub(crate) async fn app(Path(id):Path<String>,Query(q):Query<Params>)->Reply{read(Some(id),q,false).await}
pub(crate) async fn session(Query(q):Query<Params>)->Reply{read(None,q,false).await}

pub(crate) async fn read(app:Option<String>,q:Params,remote:bool)->Reply{
    let mut b=json!(q);
    if !validate(app.as_deref(),&mut b){return invalid()}
    tokio::task::spawn_blocking(move||{
        let cwd=if app.is_some(){
            match root(&b,&[]){
                Ok(dir)=>json!(dir),
                Err(e)=>return e
            }
        }else{
            let sid=text(&b["sid"]);
            if policy::read().is_none_or(|p|p.hidden.contains(sid)){return unavailable()}
            if b["scheduleRunId"].is_string()&&!crate::schedule_read::load().is_some_and(|s|
                rows(&s["runs"]).iter().any(|r|r["id"]==b["scheduleRunId"]&&r["sessionId"]==sid)){return unavailable()}
            V::Null
        };
        let Some(data)=policy::load(history::FILE)else{return failed()};
        if !data.is_null()&&!data.is_array(){return failed()}
        let runs=rows(&data).iter().filter(|row|if app.is_some(){
            row["appId"]==b["appId"]&&row["workspace"]==cwd
        }else{row["sid"]==b["sid"]&&(!b["scheduleRunId"].is_string()||row["scheduleRunId"]==b["scheduleRunId"])})
            .filter(|row|row["kind"]=="behavior"||!remote).map(|r|{
                let mut row=pick(r,"id group sid appId scheduleRunId status createdAt endedAt kind previousId version commit at stamp failureOrigin workspaceChanged");
                if !remote{
                    for k in ["path","evidence","thumbnail","criteria","workingTree"]{
                        if let Some(v)=r.get(k){row[k]=v.clone()}
                    }
                }else{row["criteria"]=pick(&r["criteria"],"behavior")}
                if row["status"]=="running"&&crate::usage::millis().saturating_sub(r["createdAt"].as_i64().unwrap_or(0))>120000{
                    row["status"]="unknown".into()
                }
                row
            }).collect::<Vec<_>>();
        (StatusCode::OK,Json(json!({"runs":runs})))
    }).await.unwrap_or_else(|_|failed())
}

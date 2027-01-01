use super::*;
use view::pick;

fn array(value:&V,keys:&str)->V{
    V::Array(value.as_array().into_iter().flatten().map(|v|pick(v,keys)).collect())
}

// Only send public board fields. Never serialize a local workspace or CLI profile.
pub(super) fn project(p:&V,full:bool)->V{
    let mut out=pick(p,"id name agent revision summaryOnly updatedAt currentVersion pausedAt archivedAt autopilot");
    if full{if let Some(label)=crate::git_review::project_alias(p){out["codeRoot"]=json!(label)}}
    out["versions"]=array(&p["versions"],if full{"number goal createdAt baseCommit completedCommit snapshotId"}else{"number"});
    out["tasks"]=V::Array(p["tasks"].as_array().into_iter().flatten().map(|t|{
        let mut card=pick(t,"id title kind version parentId stage reviewStatus reviewPaused");
        if let Some(deps)=t.get("after"){card["after"]=deps.clone()}
        if full{
            view::review::show(&mut card,t,true);
            if t["childResults"].is_object(){card["childResults"]=t["childResults"].clone()}
            links::activity::restore(&mut card,t);
            let fields=pick(t,"detail role agent model effort termId lastSessionId leaderTurnId autoExclude retryCount dispatchWait");
            card.as_object_mut().unwrap().extend(fields.as_object().unwrap().clone());
            for k in ["checks","writePaths","timeline","earlyTimes"]{if let Some(v)=t.get(k){card[k]=v.clone()}}
            if t["dispatchWait"].is_object(){card["dispatchWait"]=pick(&t["dispatchWait"],"type taskId message")}
            if t["lastRun"].is_object(){
                card["lastRun"]=pick(&t["lastRun"],"termId apiChatId apiAttemptId fileRunId agent source startedAt endedAt apiState autoModel model effort selectionStale");
            }
            if t["aiChoice"].is_object(){card["aiChoice"]=pick(&t["aiChoice"],"agent model effort")}
            if t["launchBlock"].is_object(){card["launchBlock"]=pick(&t["launchBlock"],"agent source at")}
        }
        card
    }).collect());
    out["resources"]=json!([]);
    if full{
        for k in ["goal","planFirst","worktreeIsolation","useWiki","autoModel","model","effort","maxConcurrent",
            "termIds","sessionIds","subChats","linkedProjects","tokens"]{
            if let Some(v)=p.get(k){out[k]=v.clone()}
        }
        if let Some(attempts)=p.get("attempts"){out["attempts"]=array(attempts,links::PUBLIC_ATTEMPT);}
        out["sessionRuns"]=array(&p["sessionRuns"],"sessionId taskId updatedAt status agent");
        out["resources"]=array(&p["resources"],"id name title type kind label role");
    }else{
        for k in ["termIds","sessionIds","sessionRuns"]{out[k]=json!([])}
    }
    out
}

pub(crate) async fn write(h:crate::Hub,path:&str,input:V)->Reply{
    if path=="/api/projects/start"{
        let (status,Json(mut row))=edit::run::begin(h,input,false).await;
        crate::relay::term(&mut row,true);
        return (status,Json(row))
    }
    let (status,Json(mut result))=edit::save(h,path.to_owned(),input,true).await;
    if result["project"].is_object(){result["project"]=project(&result["project"],true)}
    (status,Json(result))
}

#[test]
fn api_attempts_keep_local_model_private_and_skip_hidden_sessions(){
    let mut local=json!({"id":"fixture","tasks":[]});
    let link=json!({"attempts":[
        {"sessionId":"chat","taskId":"a","apiState":"done","apiAttemptId":"unique","model":"demo","input":"private"},
        {"sessionId":"hidden","taskId":"b","apiState":"failed","apiAttemptId":"other","model":"demo"}
    ]});
    links::apply(&mut local,&link,&HashSet::from(["hidden"])).unwrap();
    assert_eq!(local["attempts"],json!([{"sessionId":"chat","taskId":"a","apiState":"done","apiAttemptId":"unique","model":"demo"}]));
    assert_eq!(project(&local,true)["attempts"],json!([{"sessionId":"chat","taskId":"a","apiState":"done"}]));
    assert!(project(&local,false).get("attempts").is_none());
}

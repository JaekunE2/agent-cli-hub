use super::*;
pub mod history;
pub mod hint;
fn text(v:&V)->&str{v.as_str().unwrap_or_default()}
fn pick(v:&V,keys:&str)->V{
    let mut out=json!({});
    for k in keys.split_whitespace(){
        if let Some(x)=v.get(k){out[k]=x.clone()}
    }
    out
}
fn extra(out:&mut V,v:&V,keys:&str){
    for k in keys.split_whitespace(){
        let x=&v[k];
        if !x.is_null()&&x!=false&&x!=""&&x!=0{out[k]=x.clone()}
    }
}
fn target(v:&V,local:bool,snapshot:bool)->V{
    if !v.is_object(){return V::Null}
    if !text(&v["appId"]).is_empty(){
        return pick(v,if snapshot{"appId actionId appName actionLabel"}else{"appId actionId"})
    }
    let mut t=pick(v,"projectId version taskId cli");
    let root=v.get("primaryCwd").unwrap_or(&v["cwd"]);
    if local{
        extra(&mut t,v,"sessionId termId sessionLabel accountId referenceDirs");
        if snapshot{
            if !text(root).is_empty(){t["primaryCwd"]=root.clone()}
        }
        else{extra(&mut t,v,"cwd fallbackAccountId")}
    }
    if snapshot{
        t["canVerify"]=json!(!text(root).is_empty());
        extra(&mut t,v,"usedFallback");
    }else{extra(&mut t,v,"model effort")}
    t
}
pub(crate) fn needs_review(v:&V)->bool{
    !v["verification"].is_null()||!v["target"]["fallbackAccountId"].is_null()||
        matches!(text(&v["overlap"]),"queue"|"replace")||
        v["trigger"]["kind"]=="event"&&v["trigger"]["event"]=="error"
}
pub fn item(v:&V,local:bool)->V{
    let mut out=pick(v,"id name revision state overlap misfire timeoutSec nextRunAt createdAt updatedAt");
    extra(&mut out,v,"held holdUntil");
    let t=&v["trigger"];
    out["trigger"]=if local{t.clone()}else if t["kind"]=="event"{
        json!({"kind":"event","event":t["event"],"target":""})
    }else{pick(t,"kind everyMinutes anchorAt expression timeZone")};
    let inactive_timer=v["state"]=="active"&&v["nativeTimer"]!=true;
    let review=needs_review(v);
    if local{
        extra(&mut out,v,"verification prompt eventError");
        if inactive_timer{out["activationRequired"]=true.into()}
        if review{out["settingsReviewRequired"]=true.into()}
    }else if inactive_timer||review{
        // Share only the delivery status. Keep the reason and prior settings local.
        out["setupRequired"]=true.into();
        out["nextRunAt"]=V::Null;
    }
    out["target"]=target(&v["target"],local,false);
    out
}
pub fn run(v:&V,local:bool)->V{
    if !v.is_object(){return V::Null}
    let mut out=pick(v,"id scheduleId scheduleRevision trigger slotAt createdAt startedAt finishedAt durationMs status reason exitCode missedFromAt missedThroughAt");
    out["targetSnapshot"]=target(&v["targetSnapshot"],local,true);
    extra(&mut out,v,"verificationStatus");
    if v["status"]=="queued"{extra(&mut out,v,"recheckAt")}
    if local{
        for k in ["sessionId","outputSummary","errorSummary"]{
            if let Some(x)=v.get(k){out[k]=x.clone()}
        }
        extra(&mut out,v,"parentRunId parentScheduleId retryOf retryable");
    }else if let Some(msg)=hint::public(v){out["failureHint"]=json!(msg)}
    out
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn remote_setup_hides_private_settings_and_unavailable_run_time(){
        let source=json!({"state":"active","nextRunAt":"later","target":{"cli":"codex"}});
        let mut timer=source.clone();
        timer["nativeTimer"]=true.into();
        let active=item(&timer,false);
        assert_eq!(active["nextRunAt"],"later");
        assert!(active.get("setupRequired").is_none());
        for key in ["timer","verification","account"]{
            let mut old=timer.clone();
            match key{
                "timer"=>old=source.clone(),
                "verification"=>old["verification"]=json!({"path":"private.test.js"}),
                _=>old["target"]["fallbackAccountId"]="private".into()
            }
            let remote=item(&old,false);
            assert_eq!(remote["setupRequired"],true);
            assert_eq!(remote.get("nextRunAt"),Some(&V::Null));
            assert!(!remote.to_string().contains("private"));
            let local=item(&old,true);
            assert_eq!(local["nextRunAt"],"later");
            assert!(local.get("setupRequired").is_none());
        }
    }
    #[test]
    fn snapshot_and_item_cwd_precedence_and_remote_redaction(){
        let make_run=|snap:V|json!({"id":"r1","scheduleId":"s1","status":"succeeded","targetSnapshot":snap});
        let legacy=make_run(json!({"cli":"codex","primaryCwd":"D:/work/a","accountId":"acct-1","sessionId":"sid-1","termId":"1","referenceDirs":["D:/ref"]}));
        let local_legacy=run(&legacy,true);
        assert_eq!(local_legacy["targetSnapshot"]["primaryCwd"],"D:/work/a");
        assert_eq!(local_legacy["targetSnapshot"]["canVerify"],true);
        assert_eq!(local_legacy["targetSnapshot"]["accountId"],"acct-1");
        let remote_legacy=run(&legacy,false);
        assert_eq!(remote_legacy["targetSnapshot"]["canVerify"],true);
        for k in ["primaryCwd","cwd","accountId","sessionId","termId","referenceDirs"]{
            assert!(remote_legacy["targetSnapshot"].get(k).is_none());
        }

        let with_cwd=make_run(json!({"cli":"codex","cwd":"D:/work/b","accountId":"acct-2"}));
        let local_cwd=run(&with_cwd,true);
        assert_eq!(local_cwd["targetSnapshot"]["primaryCwd"],"D:/work/b");
        assert_eq!(local_cwd["targetSnapshot"]["canVerify"],true);
        let remote_cwd=run(&with_cwd,false);
        assert_eq!(remote_cwd["targetSnapshot"]["canVerify"],true);
        for k in ["primaryCwd","cwd","accountId"]{
            assert!(remote_cwd["targetSnapshot"].get(k).is_none());
        }

        let both=make_run(json!({"cli":"codex","primaryCwd":"D:/work/primary","cwd":"D:/work/fallback"}));
        let local_both=run(&both,true);
        assert_eq!(local_both["targetSnapshot"]["primaryCwd"],"D:/work/primary");
        assert_eq!(local_both["targetSnapshot"]["canVerify"],true);

        let sched=json!({"id":"s1","name":"n","state":"active","trigger":{"kind":"interval","everyMinutes":10},"target":{"cli":"codex","cwd":"D:/work/b","accountId":"acct-2","fallbackAccountId":"acct-3","sessionId":"sid-1"}});
        let local_item=item(&sched,true);
        assert_eq!(local_item["target"]["cwd"],"D:/work/b");
        assert_eq!(local_item["target"]["accountId"],"acct-2");
        assert_eq!(local_item["target"]["fallbackAccountId"],"acct-3");
        let remote_item=item(&sched,false);
        for k in ["cwd","primaryCwd","accountId","fallbackAccountId","sessionId"]{
            assert!(remote_item["target"].get(k).is_none());
        }

        let held=json!({"id":"s2","name":"h","state":"active","held":true,"holdUntil":"2026-12-31T00:00:00Z","trigger":{"kind":"interval","everyMinutes":10},"target":{"cli":"codex"}});
        assert_eq!(item(&held,true)["held"],true);
        assert_eq!(item(&held,true)["holdUntil"],"2026-12-31T00:00:00Z");
        assert_eq!(item(&held,false)["held"],true);
    }
}

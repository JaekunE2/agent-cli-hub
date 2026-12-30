use super::*;
pub(in super::super) fn follow(h:&Hub)->Result<()>{
    let cfg=mode()?;
    let grants=db()?;
    let terms=live(h)?;
    for row in rows(&all()?["items"]).iter().filter(|x|x["status"]=="running"&&x["jobId"].is_string()){
        let term=terms.iter().find(|t|label(t)==row["term"]&&t["pid"]==row["pid"]&&t["startedAt"]==row["startedAt"]&&
            (text(&row["sessionId"]).is_empty()||row["sessionId"]==t["sessionId"]));
        let evidence=if let Some(t)=term{
            let Ok(g)=grant::check(&cfg,&grants,t)else{continue};
            if g["by"]!="pickle"||g["jobId"]!=row["jobId"]{continue}
            let at=chrono::DateTime::parse_from_rfc3339(text(&row["updatedAt"])).map_or(0,|v|v.timestamp_millis());
            dots::job_summary(&json!({"id":row["jobId"],"at":at,"submitted":true}),t)
        }else{json!({"state":"gone"})};
        let state=text(&evidence["state"]);
        if state==row["jobState"]&&row["misses"].as_u64().unwrap_or(0)==0{continue}
        let status=edit(h,|d|{
            let r=find(d,text(&row["id"]))?;
            if r["status"]!="running"||r["jobId"]!=row["jobId"]{return Ok(V::Null)}
            if state=="gone"{
                let n=r["misses"].as_u64().unwrap_or(0).saturating_add(1);
                r["misses"]=n.into();
                if n<3{return Ok(V::Null)}
            }else{r["misses"]=0.into()}
            r["jobState"]=state.into();
            let msg=match state{
                "gone"|"skipped"=>{r["status"]="failed".into();"인계 세션 또는 첫 지시를 확인할 수 없습니다.".into()}
                "completed"=>{
                    r["status"]="unreported".into();
                    let s=crate::redaction::clean(text(&evidence["summary"]),&h.auth.token);
                    format!("세션이 최종 보고 없이 종료되었습니다. 마지막 응답\n{s}")
                }
                _=>return Ok(V::Null)
            };
            r["endedAt"]=iso().into();
            Ok(json!(msg))
        })?;
        if status.is_string(){
            tasks::change(h,"report",&json!({"id":row["task"],"text":status,"status":"blocked"}))?;
        }
    }
    Ok(())
}

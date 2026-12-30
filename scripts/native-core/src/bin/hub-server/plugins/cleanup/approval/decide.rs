use super::*;

pub(in crate::plugins::cleanup) fn external(c:&V,s:&mut V)->Result<()>{
    let mut requests=vec![];
    for item in rows(&s["pending"]){
        let Some(id)=item["id"].as_str()else{continue};
        let Some(row)=file(id)?.read()?else{continue};
        if item["seal"].is_string()&&matches!(text(&row["status"]),"approved"|"denied"){
            requests.push(json!({"id":id,"approve":row["status"]=="approved"}))
        }
    }
    for b in requests{decide(c,s,&b)?;}
    Ok(())
}

pub(in crate::plugins::cleanup) fn decide(c:&V,s:&mut V,b:&V)->Result<V>{
    let id=text(&b["id"]);
    let yes=b["approve"].as_bool().ok_or(BAD)?;
    let pos=rows(&s["pending"]).iter().position(|p|p["id"]==id).ok_or(UNKNOWN)?;
    let item=s["pending"][pos].clone();
    let worker=file(id)?;
    let mut ticket=worker.read()?.ok_or(INVALID)?;
    let kind=text(&item["kind"]);
    let body=&item["payload"];
    let decision=if yes{"approved"}else{"denied"};
    if ticket["requester"]!="hub-cleanup"||ticket["type"]!=kind||
        ticket["status"]!="pending"&&ticket["status"]!=decision{return Err(INVALID)}
    if yes&&(item["seal"]!=fingerprint(c,body)?||item["seal"]!=ticket["seal"]||
        crate::usage::millis().saturating_sub(item["at"].as_i64().ok_or(INVALID)?)>259200000){return Err(INVALID)}
    ticket["status"]=json!(decision);
    ticket["decidedAt"]=json!(now());
    worker.save(&ticket)?;
    s["pending"].as_array_mut().ok_or(IO)?.remove(pos);
    save(s)?;
    if yes{
        let result=match kind{
            "cleanup-confirm"=>scan::move_set(c,&body["report"],"confirm",Some(&body["proof"])),
            "cleanup-purge"=>scan::purge(c,body),
            "nas-archive"=>archive::approved(c,s,body),
            _=>return Err(INVALID)
        };
        note(s,format!("{kind} {}",if result.is_ok(){"처리 완료"}else{"처리 중단. 다시 검사하세요."}))?;
        result?;
    }else{note(s,format!("{kind} 승인 거부"))?}
    Ok(json!({"ok":true}))
}

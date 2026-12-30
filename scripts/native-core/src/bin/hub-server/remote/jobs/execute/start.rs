use super::*;
pub(super) fn run(id:&str,t:&V,s:&V,b:&V)->Result<V>{
    if t["status"]!="granted"||!t["phase"].is_null(){return Err(STALE)}
    let (mut plan,mut request)=transfer::plan(s,t,b)?;
    update(id,|t|{
        if t["status"]!="granted"||!t["phase"].is_null(){return Err(STALE)}
        t["phase"]="staging".into();
        Ok(())
    })?;
    let prepared=transfer::pack(&plan).and_then(|file|{
        let input=json!({"id":id,"node":plan["node"],"work":plan["workdir"],"temporary":plan["temporary"],"fresh":plan["fresh"],"upload":file.is_some()});
        rpc::call(s,rpc::SETUP,&input,file)
    });
    let work=match prepared{
        Ok(reply) if text(&reply["work"]).starts_with('/')&&registry::validate::dir(text(&reply["work"]))=>reply["work"].clone(),
        _=>{
            update(id,|t|{
                if t["status"]!="granted"||t["phase"]!="staging"{return Err(STALE)}
                t["status"]="released".into();t["phase"]="failed".into();
                t["endReason"]="원격 작업 폴더 준비 실패".into();t["endedAt"]=now().into();Ok(())
            })?;
            return Err((Code::BAD_GATEWAY,"원격 작업 폴더를 준비하지 못했습니다. 원본을 확인하세요."))
        }
    };
    plan["workdir"]=work.clone();
    request["work"]=work;
    plan.as_object_mut().ok_or(INVALID)?.remove("sources");
    update(id,|t|{
        if t["status"]!="granted"||t["phase"]!="staging"||target(t)?!=*s{return Err(STALE)}
        t["phase"]="launching".into();t["transfer"]=plan;t["heartbeatAt"]=now().into();
        Ok(())
    })?;
    let reply=rpc::call(s,rpc::START,&request,None).map_err(|_|UNCLEAR)?;
    let pid=reply["pid"].as_u64().filter(|p|*p>0).ok_or(UNCLEAR)?;
    update(id,|t|{
        if t["status"]!="granted"||t["phase"]!="launching"{return Err(UNCLEAR)}
        t["remoteJob"]=json!({"pid":pid,"state":"run"});
        t["phase"]="running".into();t["startedAt"]=now().into();t["heartbeatAt"]=now().into();
        Ok(())
    })?;
    Ok(json!({"ok":true,"id":id,"status":"running"}))
}

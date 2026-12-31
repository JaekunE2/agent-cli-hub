use super::*;
static JOB:Mutex<Option<(PathBuf,V)>>=Mutex::new(None);
pub fn job(root:PathBuf,start:bool)->R<V>{
    let mut current=JOB.lock().map_err(|_|IO)?;
    if let Some((path,job))=current.as_ref(){
        if path==&root && (!start||job["running"]==true){return Ok(json!({"job":job}))}
    }
    let last=folder(&root).join("last.json");
    if !start{
        let mut job=File::open(last)?.read()?.unwrap_or_default();
        if job["rows"].is_array(){job["running"]=json!(false)}else{job=V::Null}
        return Ok(json!({"job":job}))
    }
    let job=json!({"running":true,"total":0,"rows":[],"started":crate::usage::millis()});
    let _guard=RUN.try_lock().map_err(|_|BUSY)?;
    *current=Some((root.clone(),job.clone()));
    drop(_guard);
    std::thread::spawn(move||{
        let Ok(_run)=RUN.lock()else{return};
        let result=execute(&root);
        let _=update(|v|{
            v["running"]=json!(false);
            v["current"]=json!("");
            v["finished"]=json!(crate::usage::millis());
            if let Err((_,msg))=result{v["error"]=json!(msg)}
            if File::open(last).and_then(|f|f.save(v)).is_err(){v["error"]=json!(IO.1)}
        });
    });
    Ok(json!({"job":job}))
}
fn update(f:impl FnOnce(&mut V))->R<()>{
    let mut item=JOB.lock().map_err(|_|IO)?;
    f(&mut item.as_mut().ok_or(IO)?.1);
    Ok(())
}
fn execute(root:&Path)->R<()>{
    let probe=env::probe(root);
    let configured=s(&probe,"runner");
    let ready=probe["skillevaluatorReady"]==true;
    if configured=="skillevaluator"&&!ready{
        return Err((Code::SERVICE_UNAVAILABLE,
            "SkillEvaluator(uvx)가 준비되지 않았습니다. `npm --prefix hub run skill:setup`을 실행하거나 검사기를 '자동'/'로컬 정적 규칙'으로 전환하세요."));
    }
    if matches!(configured,"cli"|"api"){
        return Err((Code::NOT_IMPLEMENTED,
            "선택한 CLI/API 스킬 검사기는 아직 연결되지 않았습니다. '자동' 또는 '로컬 정적 규칙'을 선택하세요."));
    }
    let effective=if configured=="creator"{"creator"}else if configured=="skillevaluator"||configured=="auto"&&ready{"skillevaluator"}else{"local"};
    let fallback_reason=if configured=="auto"&&!ready{s(&probe,"reason")}else{""};
    update(|v|{
        v["runner"]=json!(effective);
        if !fallback_reason.is_empty(){v["fallbackReason"]=json!(fallback_reason)}
    })?;
    let path=root.join("skills");
    let mut left=4096;
    let mut items=vec![];
    for n in names(&path)?{
        if !enabled(root,&n)?{continue}
        let count=items.len();
        snapshot::targets(&path,Path::new(&n),&mut left,&mut items)?;
        if count==items.len(){items.push(PathBuf::from(&n))}
    }
    update(|v|v["total"]=json!(items.len()))?;
    for id in items{
        let group=id.iter().next().and_then(|s|s.to_str()).ok_or(BAD)?;
        if !enabled(root,group)?{continue}
        let n=id.file_name().and_then(|s|s.to_str()).filter(|s|valid(s)).ok_or(BAD)?;
        update(|v|v["current"]=json!(n))?;
        let mut row=one(root,&id,None,false,true,effective,&probe["rules"]).unwrap_or_else(|(_,msg)|json!({"error":msg}));
        if !enabled(root,group)?{continue}
        row["group"]=json!(group);row["name"]=json!(n);
        row["path"]=json!(id.to_string_lossy().replace('\\',"/"));
        update(|v|if let Some(list)=v["rows"].as_array_mut(){list.push(row)})?
    }
    Ok(())
}

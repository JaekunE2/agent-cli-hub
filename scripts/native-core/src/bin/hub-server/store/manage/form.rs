use super::*;

fn manual(raw:&V,old:&V,app:&mut V)->Result<(),Fail>{
    let session=&raw["session"];
    let id=text(&session["pinnedSessionId"]).trim();
    if id.len()>256||id.contains(['/', '\\'])||id.chars().any(char::is_control){
        return Err(bad("연결할 세션 ID를 확인하세요."))
    }
    app["session"]=json!({"autoMatchCwd":session["autoMatchCwd"]!=false,
        "preferredAgent":session["preferredAgent"].as_str().unwrap_or("claude"),
        "pinnedSessionId":id,"autoPinArtifacts":session["autoPinArtifacts"]!=false,
        "notifyOnComplete":session["notifyOnComplete"]==true});
    if raw["schedule"].is_object(){app["schedule"]=raw["schedule"].clone()}
    if raw["secretRefs"].is_array(){app["secretRefs"]=raw["secretRefs"].clone()}
    if !old.is_null(){app["createdAt"]=old["createdAt"].clone()}
    Ok(())
}

pub(super) fn normalize(id:&str,b:&V,old:&V,mode:&Change)->Result<V,Fail>{
    let store=old["storeSource"].is_object();
    let import=matches!(mode,Change::Import);
    let mut raw=old.clone();
    if !raw.is_object(){raw=json!({})}
    for (k,v) in b.as_object().ok_or_else(invalid)?{
        if import&&matches!(&**k,"env"|"session"|"schedule"|"secretRefs"|"settingValues"){continue}
        if store&&!matches!(&**k,"name"|"description"|"purpose"|"usage"|"env"|"settingValues")
            &&raw[k]!=*v{return Err(bad("스토어 앱은 설치 설정과 설명만 변경할 수 있습니다."))}
        raw[k]=v.clone()
    }
    raw["id"]=json!(id);
    let path=text(&raw["cwd"]).trim();
    let root=if path.is_empty()&&raw["type"]=="url"{Default::default()}else{input::folder(path)?};
    let mut app=manifest::normalize(&raw,&root,id)?;
    if store{
        // Preserve package identity, local preferences and extension fields on a settings-only save.
        let mut saved=old.clone();
        for key in ["name","description","purpose","usage","updatedAt"]{saved[key]=app[key].take()}
        app=saved;
    }else if import{
        for key in ["session","schedule","createdAt","secretRefs"]{
            if !old[key].is_null(){app[key]=old[key].clone()}
        }
    }else{
        manual(&raw,old,&mut app)?;
    }
    values::apply(&mut app,old,b,import)?;
    Ok(app)
}

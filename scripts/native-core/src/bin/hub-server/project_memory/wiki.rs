use super::*;
pub(super) fn policy(s:&Store,b:&V)->Output{
    if !auto::available(s){return Err(INVALID.into())}
    let mut cfg=library::config::load()?;
    let file=cfg.data.join("shared-library.json");
    if let Some(agent)=b.get("agent"){
        if cfg.external||b["binding"]!=cfg.binding{return Err("위키 연결을 다시 확인하세요.".into())}
        if !matches!(agent.as_str(),Some(""|"inherit"|"codex"|"claude"|"agy")){return Err("AI를 다시 선택하세요.".into())}
        if agent=="inherit"&&(b["defaultAgent"]!=text(&cfg.raw["defaultAgent"])||
            b["defaultIncludeRequests"]!=(cfg.raw["defaultIncludeRequests"]==true)){
            return Err("전역 설정이 변경됐습니다. 다시 확인하세요.".into())
        }
        files::ensure(&cfg.data)?;
        let original=files::read(&file,1<<20)?;
        let latest:V=serde_json::from_slice(original.as_deref().unwrap_or(b"{}")).map_err(|_|BAD)?;
        if latest!=cfg.raw{return Err(BAD.into())}
        for (key,v) in [("projects",agent.clone()),("includeRequests",json!(agent!=""&&b["includeRequest"]==true))]{
            if cfg.raw[key].is_null(){cfg.raw[key]=json!({})}
            let map=cfg.raw[key].as_object_mut().ok_or(BAD)?;
            if agent=="inherit"||v==false{map.remove(&s.key);}
            else{map.insert(s.key.clone(),v);}
        }
        let data=cfg.raw.to_string();
        if data.len()>1<<20{return Err(BAD.into())}
        if let Some(raw)=original{files::edit(&file,data.as_bytes(),&raw)?}
        else{files::create(&file,data.as_bytes())?}
    }
    let proj=text(&cfg.raw["projects"][&s.key]);
    let default_agent=text(&cfg.raw["defaultAgent"]);
    let inherit=cfg.raw["projects"].get(&s.key).is_none();
    let (effective,include_req)=cfg.learning(&s.key);
    Ok(json!({"binding":cfg.binding,"agent":proj,"effectiveAgent":text(effective),
        "inherit":inherit,"inheritedDefault":inherit&&!default_agent.is_empty(),
        "defaultAgent":default_agent,"defaultIncludeRequests":cfg.raw["defaultIncludeRequests"]==true,
        "includeRequest":include_req,"readOnly":cfg.external}))
}
pub(super) fn inspect(s:&Store,token:&str)->Output{
    let links=links::load()?;
    let mut scan=if let Some(dir)=s.dir(false)?{library::scan::project(&dir,token)?}else{Default::default()};
    for p in &mut scan.pages{
        p.as_object_mut().ok_or(BAD)?.remove("revision");
        if notes::ID.is_match(text(&p["id"])){
            p["text"]=json!(links.parse(text(&p["text"])).0);
            p["hub"]=json!(true);
        }
    }
    let mut graph=library::links::inspect(&mut scan.pages,scan.index.as_deref());
    graph["pages"]=V::Array(scan.pages);
    graph["skipped"]=json!(scan.skipped);
    Ok(graph)
}

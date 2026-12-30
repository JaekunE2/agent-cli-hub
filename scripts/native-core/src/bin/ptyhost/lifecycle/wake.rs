use super::*;
pub(super) fn resume(h:&Host,s:&mut State,id:&str,b:&V,switch:bool)->Reply{
    let old=&s.terms[id];
    let m=&*old.meta;
    let next=&b["meta"];
    let request=b["wakeId"].as_str().filter(|id|id.len()==36&&id.bytes().all(|c|c==b'-'||c.is_ascii_hexdigit()));
    if !b["wakeId"].is_null()&&request.is_none(){return changed()}
    if b["id"]!=id||b["env"]["ACH_TERM_ID"]!=id||b["env"]["ACH_HUB_PARENT_TERM"]!=id||
        next["sessionId"]!=m["hibernation"]["sessionId"]||next["agent"]!=m["agent"]||
        !matches!(next["agent"].as_str(),Some("codex"|"claude"|"agy"))||
        !next["serviceTier"].is_null()&&(next["agent"]!="codex"||!matches!(next["serviceTier"].as_str(),Some("fast"|"default")))||
        !switch&&next["accountId"].as_str().unwrap_or("default")!=m["accountId"].as_str().unwrap_or("default")||
        next["cwd"]!=m["cwd"]||b["cwd"]!=m["cwd"]||
        !m["workspaceFolders"].is_null()&&next["workspaceFolders"].is_null()||
        !crate::launch::find::allowed(id,next){return changed()}
    let generation=s.generation+1;
    let Some(mut term)=crate::pty::open(h.clone(),id.to_owned(),generation,b)else{
        return fail(409,"CLI를 시작할 수 없어 절전 세션을 유지했습니다.")
    };
    term.wake_id=request.map(str::to_owned);
    let meta=Arc::make_mut(&mut term.meta);
    meta["nativeWake"]=m["hibernation"]["sessionId"].clone();
    if switch{
        crate::term::keep_fast(m,&mut meta["nativeSwitch"]);
        for k in ["accountId","model","effort"]{meta["nativeSwitch"][k]=m[k].clone()}
    }
    for key in ["parentTermId","parentStartedAt","windowParent","customTitle"]{
        if let Some(v)=m.get(key){meta[key]=v.clone()}
    }
    term.started=term.started.max(old.started+1);
    let reply=json!({"ok":true,"id":id,"startedAt":term.started,"generation":term.generation,"wakeId":request});
    let info=term.info();
    s.generation=generation;
    s.terms.insert(id.into(),term);
    h.emit(s,json!({"type":"spawned","term":info}));
    (200,reply)
}
pub(crate) fn rolled_back(t:&mut Term)->bool{
    if !t.meta["nativeWake"].is_string()||t.meta["nativeWake"]!=t.meta["sessionId"]||t.write!=0||
        !t.meta["queuedChat"].is_null()&&!t.meta["queuedChat"].as_array().is_some_and(Vec::is_empty){return false}
    let m=Arc::make_mut(&mut t.meta);
    if let Some(prior)=m.as_object_mut().and_then(|o|o.remove("nativeSwitch")){
        for k in ["accountId","model","effort","serviceTier"]{m[k]=prior[k].clone()}
    }
    m["hibernation"]=json!({"sessionId":m["nativeWake"].take()});
    true
}
pub(super) fn confirm(h:&Host,id:&str,row:&V)->Reply{
    if let Some(request)=row["wakeId"].as_str(){
        let Ok(s)=h.state.lock()else{return changed()};
        let Some(t)=s.terms.get(id)else{return changed()};
        if t.wake_id.as_deref()!=Some(request)||row["generation"]!=t.generation||
            row["sessionId"]!=t.meta["sessionId"]||t.process.is_none(){return changed()}
        if t.meta["nativeWake"].is_null(){return (200,json!({"ok":true,"ready":true}))}
    }
    let ready=crate::read::with_screen(h,id,0,|t|{
        if row["generation"]!=t.generation||t.process.is_none()||t.meta["sessionId"]!=row["sessionId"]{
            return Err("changed")
        }
        Ok((t.revision,t.write>0))
    },|c,(revision,typed),_|{
        let prompt=c.lines.iter().rev().take(10).any(|line|
            line.trim().starts_with(['›','❯','>']));
        (revision,typed||prompt||crate::approval::waiting(&c.lines))
    });
    let Ok((revision,shown))=ready else{return changed()};
    let Ok(mut s)=h.state.lock()else{return changed()};
    let Some(t)=s.terms.get_mut(id)else{return changed()};
    if row["generation"]!=t.generation||t.process.is_none()||row["sessionId"]!=t.meta["nativeWake"]{return changed()}
    let yes=shown&&t.revision==revision;
    if yes{
        let m=Arc::make_mut(&mut t.meta).as_object_mut().unwrap();
        m.remove("nativeWake");
        m.remove("nativeSwitch");
    }
    (200,json!({"ok":true,"ready":yes}))
}

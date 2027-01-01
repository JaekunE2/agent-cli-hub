use super::*;

pub(super) fn valid(s:&str)->bool{
    (4..=120).contains(&s.len())&&s.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'_'|b'-'))
}
pub(super) fn visible(id:&str)->bool{
    history::policy::read().is_some_and(|p|!p.hidden.contains(id))&&
        history::policy::archived().is_some_and(|a|!a.contains(id))
}
pub(super) fn available(s:&Store)->bool{
    s.cwd.parent().is_some()&&store::folder(&s.home)!=s.key&&files::directory(&s.cwd).unwrap_or(false)
}
pub(super) fn enabled(s:&Store,id:&str)->bool{
    state(s,&json!({"sessionId":id}),false).is_ok_and(|v|v["enabled"]==true)
}
pub(super) fn state(s:&Store,b:&V,local:bool)->Output{
    if s.root.is_none(){return Ok(json!({"enabled":false,"disconnected":true}))}
    if !available(s){return Ok(json!({"enabled":false,"unavailable":true}))}
    if b.get("sessionId").is_some_and(|v|!v.is_null()&&!v.is_string()){return Err("세션 ID를 확인하세요.".into())}
    let sid=text(&b["sessionId"]);
    let change=text(&b["mode"]);
    let project=sid.is_empty();
    if !project&&!valid(sid){return Err("세션 ID를 확인하세요.".into())}
    let create=if project{b["enabled"]==true}else{matches!(change,"on"|"off")};
    let dir=s.dir(create)?;
    let mut enabled=false;
    let mut mode="inherit".to_owned();
    if let Some(dir)=&dir{
        let flag=dir.join(".auto-on");
        enabled=files::read(&flag,32)?.is_some();
        if project{
            if !enabled&&b["enabled"]==true{files::create(&flag,b"")?;enabled=true}
            if enabled&&b["enabled"]==false{fs::remove_file(flag).map_err(|_|BAD)?;enabled=false}
        }else{
            let file=dir.join(format!(".session-{}",hash(sid)));
            let current=files::read(&file,16)?;
            match (change,current){
                ("inherit",Some(_))=>fs::remove_file(file).map_err(|_|BAD)?,
                ("on"|"off",_)=>{files::atomic(&file,change.as_bytes())?;mode=change.into()},
                (_,Some(bytes))=>mode=String::from_utf8(bytes).map_err(|_|BAD)?,
                _=>{}
            }
        }
    }
    let mut out=json!({"enabled":enabled});
    if !project||dir.is_none(){
        out=json!({"enabled":if mode=="inherit"{enabled}else{mode=="on"},"projectEnabled":enabled,"mode":mode});
    }
    if local&&!project&&out["enabled"]==true&&lookup::Scope::new(s,b).is_ok_and(|scope|scope.current(sid)){
        if let Some(dir)=&dir{out["context"]=recall::boundary::status(dir,sid)}
    }
    if local&&project{
        out["skills"]=json!(true);
        if let Ok(mut wiki)=wiki::policy(s,&V::Null){
            wiki["history"]=json!(true);
            out["wiki"]=wiki;
        }
    }
    Ok(out)
}

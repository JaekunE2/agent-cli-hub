use super::*;
use crate::library::files as disk;
pub(super) fn folder(s:&str)->Result<PathBuf>{
    let p=if s.is_empty(){
        PathBuf::from(std::env::var_os(if cfg!(windows){"USERPROFILE"}else{"HOME"}).ok_or(IO)?).join("pickle-work")
    }else{disk::absolute(s).map_err(|_|DENY)?};
    if p.parent().is_none()||p.iter().any(|v|jobs::transfer::sensitive(&v.to_string_lossy().to_ascii_lowercase())){return Err(DENY)}
    Ok(p)
}
pub(super) fn open(h:&Hub,id:&str)->Result<V>{
    let cfg=mode()?;
    let path=folder(text(&cfg["sessionCwd"]))?;
    disk::ensure(&path).map_err(|_|DENY)?;
    let key=secret()?;
    let req=update(h,|d|{
        let r=d["reqs"].as_array_mut().ok_or(IO)?.iter_mut().find(|r|r["id"]==id).ok_or(ABSENT)?;
        if r["status"]!="approved"{return Err(COLLISION)}
        r["status"]="opening".into();
        r["launchId"]=key.clone().into();
        Ok(r.clone())
    })?;
    let kind=if req["handoff"].is_string()&&req["agent"]=="codex"{"codex"}else{"claude"};
    let b=json!({"kind":kind,"title":format!("피클 · {}",text(&req["title"])),
        "cwd":path,"launchId":key,"skipPermissions":false});
    let (code,Json(term))=Handle::current().block_on(crate::launch::run(h.clone(),b,true,false,true));
    let granted=if code==Code::OK&&term["existing"]!=true{
        live(h)?.into_iter().find(|t|t["id"]==term["id"]&&t["startedAt"]==term["startedAt"]&&t["agent"]==kind)
    }else{None};
    let mut result=update(h,|d|{
        let r=d["reqs"].as_array_mut().ok_or(IO)?.iter_mut().find(|r|r["id"]==id).ok_or(ABSENT)?;
        if r["status"]!="opening"||r["launchId"]!=key{return Err(COLLISION)}
        let Some(t)=&granted else{r["status"]="failed".into();return Ok(r.clone())};
        r["status"]="open".into();r["term"]=label(t).into();r["openedAt"]=iso().into();
        let mut g=grant::row(t,"pickle");
        if r["handoff"].is_string(){
            r["jobId"]=secret()?.into();g["jobId"]=r["jobId"].clone();
            for k in ["startedAt","pid","sessionId"]{r[k]=t[k].clone()}
        }
        g["task"]=r["task"].clone();g["req"]=id.into();
        let out=r.clone();
        d["grants"].as_array_mut().ok_or(IO)?.push(g);
        Ok(out)
    })?;
    if granted.is_some(){
        let body=json!({"term":result["term"],"text":req["prompt"],"request":id});
        let delivered=operate::send(h,"send_session",&body).is_ok();
        result["delivered"]=delivered.into();
        if !delivered{
            let _=tasks::change(h,"report",&json!({"id":result["task"],"text":"세션이 열렸지만 첫 지시를 전달하지 못했습니다. 세션을 확인하세요.","status":"blocked"}));
        }
    }
    Ok(result)
}

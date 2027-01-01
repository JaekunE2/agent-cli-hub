use super::*;
use crate::projects::{edit::run::chat_folder,existing};
use std::path::PathBuf;
pub(super) fn lookup(b:&V,terms:&[V])->ResultRun<(PathBuf,V)>{
    if b["project"].is_null(){return Ok((external::root(b,terms)?,V::Null))}
    let p=existing(text(&b["project"])).ok_or_else(missing)?;
    let t=rows(&p["tasks"]).iter().find(|v|v["id"]==b["task"]).ok_or_else(missing)?;
    let root=chat_folder(&p,t).ok_or_else(conflict)?;
    let scope=scope(&p,t);
    if let Some(saved)=b.get("taskScope"){
        if saved!=&scope{return Err(conflict())}
    }
    Ok((root,scope))
}
pub(super) fn perform(h:&Hub,b:&V,root:PathBuf,scope:V,terms:&[V])->ResultRun<V>{
    let previous=history::previous(b)?;
    let path=if previous.is_null(){text(&b["path"])}else{text(&previous["path"])};
    let note=if previous.is_null(){text(&b["behavior"])}else{text(&previous["criteria"]["behavior"])}.trim();
    let private=|s:&str|crate::redaction::clean(s,&h.auth.token)!=s;
    if note.is_empty()||note.encode_utf16().count()>500||note.chars().any(char::is_control)||
        private(note)||private(path){return Err(invalid())}
    let (trust,version)=target::verify(&root,path).ok_or_else(invalid)?;
    let cwd=root.to_str().ok_or_else(invalid)?;
    if !previous.is_null()&&(previous["version"]!=version||previous["workspace"]!=cwd){return Err(conflict())}
    let before=tree::read(cwd);
    let mut row=json!({"project":b["project"],"task":b["task"],"kind":"behavior","taskScope":scope,
        "status":"running","workspace":cwd,"path":path,"version":version,"criteria":{"behavior":note}});
    if scope.is_null(){
        let fields=row.as_object_mut().unwrap();
        for key in ["project","task","taskScope"]{fields.remove(key);}
        for key in ["sid","appId","scheduleRunId"]{
            if b[key].is_string(){row[key]=b[key].clone()}
        }
        if b["appId"].is_string()&&previous["scheduleRunId"].is_string(){row["scheduleRunId"]=previous["scheduleRunId"].clone()}
    }
    let modules=if scope.is_null(){None}else{dependencies::lookup(b,&root,path)};
    if let Some(m)=&modules{row["packageFingerprint"]=json!(m.key)}
    if !previous.is_null()&&previous["packageFingerprint"]!=row["packageFingerprint"]{return Err(conflict())}
    let started=history::push(row.clone(),&previous)?;
    let valid=||lookup(b,terms).is_ok_and(|(dir,s)|dir==root&&s==scope)&&
        target::verify(&root,path).is_some_and(|(id,v)|trust==id&&version==v)&&
        (modules.is_none()||dependencies::lookup(b,&root,path)==modules);
    let report=if valid(){execute::run(&root,path,modules.as_ref())}else{None};
    row["status"]=json!("unknown");
    if let Some(v)=report{
        row["evidence"]=v["evidence"].clone();
        if valid()&&before.is_some()&&before==tree::read(cwd){
            row["status"]=v["status"].clone();
            match before{
                Some(head@V::String(_))=>row["commit"]=head,
                Some(stamp@V::Object(_))=>row["workingTree"]=stamp,
                _=>{}
            }
        }else{row["workspaceChanged"]=json!(true)}
    }
    let mut saved=history::push(row,&started)?;
    saved.as_object_mut().unwrap().remove("workspace");
    Ok(json!({"run":saved}))
}

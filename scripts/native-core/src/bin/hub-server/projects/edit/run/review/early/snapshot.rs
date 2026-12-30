use super::*;
use crate::schedule::storage::digest;
use crate::library::files;
use std::time::UNIX_EPOCH;
fn context(p:&V,t:&V)->V{
    let mut ctx=evidence::basis(p,t);
    ctx.as_object_mut().unwrap().remove("taskOutput");
    ctx
}
pub(super) fn basis(p:&V,t:&V,target:&V,head:&str)->String{
    let run=&t["lastRun"];
    let binding=json!([p["id"],p["cwd"],p["decisions"],p["reviewSettings"],t["id"],
        run["runId"],run["startedAt"],t["worktreePath"],t["startBase"],target,head,context(p,t)]);
    digest(binding.to_string().as_bytes())
}
pub(super) fn key(basis:&str,row:&V,files:&V)->Option<String>{
    let name=row["file"].as_str()?;
    let hash=digest(files[name].as_str()?.as_bytes());
    Some(digest(json!([basis,row["id"],name,hash]).to_string().as_bytes()))
}
pub(super) fn collect(p:&V,t:&V,names:&[String],basis:&str,token:&str)->Option<evidence::Evidence>{
    let root=writer::folder(p,t)?;
    let start=t["lastRun"]["startedAt"].as_u64()?;
    let prefix=text(&t["startBase"]["prefix"]);
    let mut chosen=vec![];
    let mut keys=vec![];
    for (i,check) in rows(&t["checks"]).iter().enumerate(){
        let Some(name)=evidence::tag(text(check))else{continue};
        if !rows(&t["writePaths"]).iter().any(|s|s==name)||
            !names.iter().any(|s|s.strip_prefix(prefix)==Some(name))||
            !evidence::sources::privacy::allowed(name,token){continue}
        let path=root.join(name);
        if !path.starts_with(&root)||!files::directory(path.parent()?).ok()?{continue}
        let Ok(meta)=path.symlink_metadata()else{continue};
        let when=meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64;
        if !meta.is_file()||meta.len()==0||when<start||now().saturating_sub(when)<1800{continue}
        chosen.push(json!({"id":i+1,"text":check,"file":name}));
        if !keys.contains(&json!(name)){keys.push(json!(name))}
    }
    if keys.is_empty(){return None}
    let files=evidence::sources::read(&json!({"writePaths":keys}),&root,token);
    let mut items=vec![];
    for mut item in chosen{
        let Some(id)=key(basis,&item,&files)else{continue};
        if cache::known(&id){continue}
        item["fingerprint"]=json!(id);
        items.push(item);
    }
    (!items.is_empty()).then(||evidence::Evidence{items,files,stamp:V::Null,context:context(p,t)})
}

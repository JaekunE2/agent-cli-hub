use super::*;
pub(in crate::remote::access::pickle) fn attach(h:&Hub,b:&V)->Result<V>{
    let p=checked::absolute(text(&b["path"])).map_err(|_|DENY)?;
    let home=std::env::current_dir().map_err(|_|IO)?;
    if p.starts_with(&home)||p.iter().any(|v|jobs::transfer::sensitive(&v.to_string_lossy().to_ascii_lowercase()))
        ||!checked::directory(p.parent().ok_or(INVALID)?).unwrap_or(false){return Err(DENY)}
    let raw=checked::read(&p,MAX).map_err(|_|FULL)?.ok_or(ABSENT)?;
    let mut meta=b.clone();
    if text(&meta["name"]).is_empty(){meta["name"]=p.file_name().ok_or(INVALID)?.to_string_lossy().into_owned().into()}
    store(h,&meta,&raw,None)
}
pub(in crate::remote::access::pickle) fn store(h:&Hub,b:&V,raw:&[u8],base:Option<&str>)->Result<V>{
    if raw.len()>MAX{return Err(FULL)}
    let name=clean(text(&b["name"]),120);
    if !jobs::transfer::name(&name)||name.is_empty()||name.contains([':','/','\\','<','>','"','|','*','?'])||name.starts_with('.')||
        jobs::transfer::sensitive(&name.to_ascii_lowercase()){return Err(INVALID)}
    let task=text(&b["task"]);
    if !task.is_empty()&&tasks::find(&tasks::get()?,task)?["status"]=="dropped"{return Err(COLLISION)}
    if raw.windows(h.auth.token.len()).any(|w|w==h.auth.token.as_bytes()){return Err(DENY)}
    if base.is_none(){
        if let Ok(t)=std::str::from_utf8(raw){
            if crate::redaction::clean(t,&h.auth.token)!=t{return Err(DENY)}
        }
    }
    let f=register::write(&name,raw,task,clean(text(&b["note"]),500),base.is_some())?;
    if !task.is_empty(){
        let note=format!("{}\n@{}",text(&f["note"]),text(&f["id"]));
        tasks::change(h,if base.is_some(){"reply"}else{"say"},&json!({"id":task,"text":note,"by":b["by"]}))?;
    }
    if f["transcript"]["status"]=="queued"{stt::wake()}
    crate::events::publish(&h.bus,"pickle",&json!({"file":f["id"]}));
    let mut out=view(&f,base);
    out["ok"]=true.into();Ok(out)
}
mod register;

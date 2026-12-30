use super::*;
mod material;
pub(super) struct Plan{
    pub body:V,pub branch:V,pub prompt:String,pub saved:Option<edit::Saved>
}
pub(super) fn prepare(q:Input,s:Snapshot,cwd:String,port:u16)->Result<Plan>{
    if !s.unchanged(){return Err(stale())}
    let target=q.target.as_deref().unwrap_or(s.src.agent);
    let rewind=q.mode=="rewind-edit";
    let mut label=if q.mode=="fork-edit"{clean(&q.request,36)}else{clean(s.title.trim_start_matches("(분기) "),32)};
    if label.is_empty(){label=q.id[..8].into()}
    let recovery=q.mode=="recover";
    let title=if rewind{s.title.clone()}else if recovery{format!("(복구) {label}")}else{format!("(분기) {label}")};
    let mut spec=json!({"kind":target,"cwd":cwd,"title":title});
    for k in ["account","model","effort","serviceTier"]{
        if let Some(value)=q.fields[k].as_str(){spec[k]=value.into()}
    }
    if rewind{spec["resume"]=q.id.clone().into()}
    let mut body=crate::launch::project(spec,false,port)?;
    let native=!recovery&&matches!(target,"codex"|"claude")&&target==s.src.agent;
    let prompt=if native{q.request.clone()}else{s.context.clone()};
    if !native&&prompt.is_empty(){return Err(stale())}
    let mut saved=None;
    if rewind{
        saved=Some(edit::write(&s,&q)?);
    }else if native{material::child(&s,&q,&cwd,&title,&mut body)?}
    let branch=json!({"id":uuid()?,"createdAt":crate::usage::millis(),"mode":if recovery{"handoff"}else{q.mode.as_str()},
        "parentSessionId":q.id,"childSessionId":body["meta"]["sessionId"],"sourceAgent":s.src.agent,
        "targetAgent":target,"atIndex":s.index,"branchTitle":title,"anchorText":s.anchor,"native":native});
    Ok(Plan{body,branch,prompt,saved})
}

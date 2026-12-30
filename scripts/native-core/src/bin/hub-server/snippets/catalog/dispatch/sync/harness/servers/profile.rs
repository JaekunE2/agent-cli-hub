use super::*;
pub(super) fn prepare(root:&Path,cli:&str,token:&str,all:&V,owners:&mut V,
                       verified:&mut HashMap<String,bool>,rows:&mut Vec<V>)->R<Option<Change>>{
    let p=inspect::Profile::load(cli)?;
    let before=text(&p.mcp)?;
    let raw=before.as_deref().unwrap_or(if cli=="codex"{""}else{"{}"});
    let mut original=std::collections::BTreeMap::new();
    if !inspect::parse(raw,cli,&mut original){return Err(BAD)}
    let edits=decide::changes(root,cli,token,all,owners,&p,verified,rows)?;
    if edits.is_empty(){return Ok(None)}
    let after=if cli=="codex"{codex::patch(raw,&edits,owners)?}else{json::patch(raw,&edits,owners)?};
    let mut next=std::collections::BTreeMap::new();
    if after.len()>1048576||!inspect::parse(&after,cli,&mut next){return Err(BAD)}
    for e in &edits{
        original.remove(&e.name);
        let actual=next.remove(&e.name);
        match (e.config.as_ref(),actual){
            (Some(_),Some(v)) if v["enabled"]!=false&&mcp::endpoint(&v)==mcp::endpoint(&all[&e.name])=>{},
            (None,None)=>{},
            _=>return Err(BAD),
        }
    }
    if original!=next{return Err(STALE)}
    Ok(Some(Change{path:p.mcp,before,after}))
}

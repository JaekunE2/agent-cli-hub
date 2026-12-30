use super::*;
pub(super) fn patch(raw:&str,edits:&[Edit],owners:&mut V)->R<String>{
    let mut out=raw.to_owned();
    for edit in edits{
        let name=&edit.name;
        let key=digest(name.as_bytes());
        let start=format!("# hub-vault:mcp {key} begin\n");
        let end=format!("# hub-vault:mcp {key} end\n");
        if let Some(hash)=edit.previous.as_deref(){
            if out.matches(&start).count()!=1||out.matches(&end).count()!=1{return Err(STALE)}
            let from=out.find(&start).ok_or(STALE)?;
            let to=out.find(&end).ok_or(STALE)?+end.len();
            let old=out.get(from..to).ok_or(STALE)?;
            if digest(old.as_bytes())!=hash{return Err(STALE)}
            out.replace_range(from..to,"");
            owners.as_object_mut().ok_or(IO)?.remove(name);
        }else if out.contains(&start)||out.contains(&end){return Err(STALE)}
        if let Some(config)=&edit.config{
            let body=format!("{start}{}{end}",format::render(name,config)?);
            if !out.is_empty()&&!out.ends_with('\n'){out.push('\n')}
            out.push_str(&body);
            owners[name]=json!(digest(body.as_bytes()));
        }
    }
    Ok(out)
}

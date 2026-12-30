use super::*;
mod copy;
pub use copy::skill;
pub fn server(root:&Path,b:&V,cli:&str,n:&str,token:&str)->R<()>{
    let p=inspect::Profile::load(cli)?;
    let mut row=p.servers.get(n).ok_or(STALE)?.clone();
    if !source::safe_server(&row,token){return Err(source::PROTECTED)}
    let (f,mut all)=object(root.join("mcp/servers.json"))?;
    if all.get(n).is_some(){return Err(STALE)}
    row.as_object_mut().ok_or(BAD)?.retain(|_,v|!(v.is_null()||v.as_str()==Some("")||v.as_object().is_some_and(|o|o.is_empty())));
    row["source"]=json!(cli);
    row["targets"]=if n=="node_repl"{json!(["codex"])}else{targets(b,false)};
    row["enabled"]=json!(b["enabled"]!=false && row["enabled"]!=false);
    if n=="node_repl"{row["cliOnly"]=json!(true)}
    all[n]=row;
    f.save(&all)
}
pub fn rule_file(root:&Path,b:&V,cli:&str,src:&Path,n:&str,gather:bool,token:&str)->R<()>{
    let name=format!("{cli}-{n}");
    let raw=text(src)?.ok_or(STALE)?;
    if crate::redaction::clean(&raw,token)!=raw{return Err(source::PROTECTED)}
    let target=if gather{json!([cli])}else{targets(b,false)};
    let row=json!({"name":name,"action":"save-rule","content":raw,"createOnly":true,
        "enabled":!gather&&b["enabled"]!=false,"targets":target});
    documents::change(root,&row,false)?;
    let (f,mut m)=object(root.join("manifest.json"))?;
    m["rules"][name]["source"]=json!(cli);
    f.save(&m)
}
pub fn harness(root:&Path,cli:&str,token:&str)->R<bool>{
    let p=inspect::Profile::load(cli)?;
    let blocks=regex::Regex::new("(?s)<!-- hub-vault:begin -->.*?<!-- hub-vault:end -->\\r?\\n?").map_err(|_|IO)?;
    let custom=blocks.replace_all(&p.harness_body,"");
    let t=custom.trim();
    if t.is_empty(){return Ok(false)}
    if crate::redaction::clean(t,token)!=t{return Err(source::PROTECTED)}
    let path=root.join("harness/shared.md");
    let old=text(&path)?;
    let prev=old.as_deref().unwrap_or_default();
    if prev.contains(t){return Ok(false)}
    let merged=format!("{}\n\n<!-- imported-from: {cli} -->\n{t}\n",prev.trim_end());
    put(&path,&merged,old.as_deref())?;
    Ok(true)
}

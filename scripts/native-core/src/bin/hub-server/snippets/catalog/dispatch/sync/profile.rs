use super::*;
pub(super) const BEGIN:&str="<!-- hub-vault:begin -->";
pub(super) const END:&str="<!-- hub-vault:end -->";

fn matches_block(raw:&str,expected:&str)->bool{
    let current=raw.replace("\r\n","\n");
    if expected.is_empty(){return !current.contains(BEGIN)&&!current.contains(END)}
    if current.matches(BEGIN).count()!=1||current.matches(END).count()!=1{return false}
    current.split_once(BEGIN).and_then(|(_,rest)|rest.split_once(END))
        .is_some_and(|(body,_)|body.trim()==expected.replace("\r\n","\n").trim())
}

// Verify the final profile, including disabled and mismatched MCP settings.
pub(super) fn verified(root:&Path,p:&inspect::Profile,cli:&str,m:&V,servers:&V)->R<bool>{
    let enabled=|v:&V|v["enabled"]!=false&&targets(v,false).as_array().is_some_and(|v|v.iter().any(|id|id==cli));
    for (n,cfg) in servers.as_object().ok_or(IO)?{
        let actual=p.servers.get(n).filter(|v|v["enabled"]!=false);
        if enabled(cfg){
            if actual.is_none_or(|v|mcp::endpoint(v)!=mcp::endpoint(cfg)){return Ok(false)}
        }else if actual.is_some_and(|v|mcp::endpoint(v)==mcp::endpoint(cfg)){return Ok(false)}
    }
    Ok(!has_source(root,m)?||matches_block(&p.harness_body,&expected(root,cli,m)?))
}
// An empty first installation must never clear the previous Vault's managed
// profile. Explicitly clearing shared.md or removing the last rule is distinct.
pub(super) fn has_source(root:&Path,m:&V)->R<bool>{
    Ok(m["rules"].is_object()||text(&root.join("harness/shared.md"))?.is_some()||
        names(&root.join("harness/rules"))?.iter().any(|n|rule(n)))
}
pub(super) fn expected(root:&Path,cli:&str,m:&V)->R<String>{
    let enabled=|v:&V|v["enabled"]!=false&&targets(v,false).as_array().is_some_and(|v|v.iter().any(|id|id==cli));
    let dir=root.join("harness/rules");
    let mut expected=text(&root.join("harness/shared.md"))?.unwrap_or_default().trim().to_owned();
    for name in names(&dir)?.into_iter().filter(|n|rule(n)&&enabled(&m["rules"][n])){
        let source=text(&dir.join(&name))?.ok_or(IO)?;
        if expected.len()+source.len()>8*1024*1024{return Err(IO)}
        if !expected.is_empty(){expected.push_str("\n\n")}
        expected.push_str(&format!("## [규칙: {name}]\n{}",source.trim()));
    }
    Ok(expected)
}

#[test]
fn compare_managed_section_only(){
    assert!(matches_block("local\n<!-- hub-vault:begin -->\r\nbody\r\n<!-- hub-vault:end -->","body"));
    assert!(!matches_block("body","body"));
    assert!(!matches_block(BEGIN,""));
    assert!(!matches_block(&format!("{BEGIN}old{END}"),"next"));
    assert!(!matches_block(&format!("{BEGIN}ok{END}{BEGIN}ok{END}"),"ok"));
}

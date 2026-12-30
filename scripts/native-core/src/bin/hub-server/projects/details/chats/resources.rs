use super::*;

fn reason(v:&V)->Option<&str>{
    let s=v.as_str()?;
    matches!(s,"missing"|"empty"|"disabled"|"unsupported-target"|"unsupported-cli"|
        "autoload-disabled"|"sync-failed"|"mcp-missing"|"mcp-invalid"|"mcp-unsupported"|
        "mcp-disabled"|"mcp-activation-failed"|"mcp-unreachable"|"mcp-config-changed").then_some(s)
}
fn name(v:&V,token:&str)->Option<String>{
    let id=v.as_str()?;
    if id=="shared"{return Some(id.to_owned())}
    let (kind,n)=id.split_once(':')?;
    if !matches!(kind,"skill"|"rule"|"mcp")||n.chars().count()>80||n.contains(['\\','/',':'])||
        n.chars().any(char::is_control){return None}
    Some(crate::redaction::clean(id,token))
}
pub(super) fn visible(value:&V,token:&str)->V{
    let records=rows(value);
    let mut out=vec![];
    for v in &records[records.len().saturating_sub(50)..]{
        let area=text(&v["area"]);
        let agent=text(&v["agent"]);
        if !matches!(area,"terminal"|"plan"|"subchat"|"review")||
            !matches!(agent,"claude"|"codex"|"agy"|"cursor"|"local"){continue}
        let applied=rows(&v["applied"]).iter().take(128).filter_map(|id|name(id,token)).collect::<Vec<_>>();
        let omitted=rows(&v["omitted"]).iter().take(128).filter_map(|e|{
            let id=name(&e["id"],token)?;
            let reason=reason(&e["reason"])?;
            Some(json!({"id":id,"reason":reason}))
        }).collect::<Vec<_>>();
        out.push(json!({"area":area,"agent":agent,"at":v["at"].as_u64().unwrap_or(0),
            "applied":applied,"omitted":omitted,"error":reason(&v["error"])}));
    }
    V::Array(out)
}

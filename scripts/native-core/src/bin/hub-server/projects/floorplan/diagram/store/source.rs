use super::*;
use sha2::{Digest,Sha256};
use base64::{Engine,engine::general_purpose::STANDARD};
pub(super) fn sandbox(res:&mut Response)->Check<()>{
    let raw=include_str!("../controls.html").trim();
    let script=raw.strip_prefix("<script>").and_then(|v|v.strip_suffix("</script>")).ok_or_else(failed)?;
    let hash=STANDARD.encode(Sha256::digest(script.replace("\r\n","\n").as_bytes()));
    let policy=format!("sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-{hash}'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'");
    res.headers_mut().insert("content-security-policy",policy.parse().map_err(|_|failed())?);
    Ok(())
}
fn redact(s:&str,token:&str)->String{
    if scan::sensitive(s){"[비공개]".into()}else{clean(s,token).chars().take(400).collect()}
}
pub(in super::super) fn snapshot(node:&V,body:&str,token:&str)->V{
    let mut data=graph::details(node);
    let n=data["line"].as_u64().unwrap_or(1) as usize;
    let from=n.saturating_sub(6);
    let lines=body.lines().skip(from).take(n+8-from).map(|s|redact(s,token)).collect::<Vec<_>>();
    data["first"]=json!(from+1);
    data["lines"]=json!(lines);
    data
}
pub(super) fn lookup(buf:&[u8],q:&Params,token:&str)->Check<Response>{
    let id=q.get("node").filter(|n|n.len()==21&&n.strip_prefix("node-")
        .is_some_and(|s|s.bytes().all(|b|b.is_ascii_hexdigit()))).ok_or_else(missing)?;
    let list:Vec<V>=serde_json::from_slice(buf).map_err(|_|missing())?;
    let row=list.into_iter().find(|r|r["id"]==*id).ok_or_else(missing)?;
    let path=s(&row["path"]);
    if path.contains("..")||path.starts_with(['/', '\\'])||path.contains(':')||!crate::git_review::code_allowed(path){
        return Err(missing())
    }
    let lines=rows(&row["lines"]).iter().take(14).map(|s|redact(s.as_str().unwrap_or(""),token)).collect::<Vec<_>>();
    Ok(Json(json!({"id":id,"path":clean(path,token),"first":row["first"],"line":row["line"],"lines":lines})).into_response())
}

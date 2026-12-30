use super::*;

pub(super) enum Request{
    Preview(V),
    Process(stdio::Plan),
    Http(reqwest::Url),
}

pub(super) fn prepare(b:&V,root:&Path,n:&str,cfg:&V,port:u16)->R<Request>{
    let local=s(cfg,"url").is_empty();
    let checking=b["preview"]==true||b.get("confirmed").is_some()||b.get("proof").is_some();
    if !checking&&local{
        return Err((Code::NOT_IMPLEMENTED,"허브에서 등록된 실행 정보를 확인한 뒤 검사하세요."))
    }
    if checking&&b["preview"]!=true{confirm::pending(b)?}
    let plan=local.then(||stdio::Plan::checked(cfg)).transpose()?;
    let url=(!local).then(||wire::local(s(cfg,"url"),port)).transpose()?;
    if checking{
        if let Some(preview)=confirm::approve(b,root,n,cfg,plan.as_ref())?{return Ok(Request::Preview(preview))}
    }
    // The executable and script are already open, but the Vault entry might have changed.
    if root!=vault()?||object(root.join("mcp/servers.json"))?.1[n]!=*cfg{return Err(STALE)}
    if let Some(p)=plan{Ok(Request::Process(p))}else{Ok(Request::Http(url.ok_or(BAD)?))}
}

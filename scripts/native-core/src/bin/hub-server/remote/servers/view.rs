use super::*;
pub(super) fn present(s:&V,state:&V,relay:bool)->V{
    let id=text(&s["id"]);
    let enabled=state["resources"][id]["enabled"].as_bool().unwrap_or(s["enabled"]!=false);
    let valid=registry::validate::server(s).is_ok();
    let password=credentials::exists(s);
    let has_key=!text(&s["key"]).is_empty();
    let cli=valid&&s["remoteCliEnabled"]!=false;
    let probe=probe::latest(s);
    let mut out=json!({"id":id,"name":s["name"].as_str().unwrap_or(id),"source":s["source"],
        "enabled":enabled,"canLaunch":valid&&!relay,"remoteCliEnabled":cli&&!relay,
        "reachable":probe["ok"],"checkedAt":probe["probedAt"],"error":probe["error"]});
    if relay{return out}
    for k in ["ssh","port","key","workdir","python","remotePaths","remoteExtraPath"]{
        if !s[k].is_null(){out[k]=s[k].clone()}
    }
    out["remoteDir"]=s["workdir"].as_str().or_else(||s["remoteDir"].as_str()).unwrap_or("").into();
    out["auto"]=(s["auto"]==true).into();
    out["hasKey"]=has_key.into();
    out["hasPassword"]=password.into();
    out["syncVault"]=false.into();
    out["probe"]=probe;
    out
}

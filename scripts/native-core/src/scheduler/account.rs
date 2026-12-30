use super::*;
fn spent(a:&V)->bool{
    ["fiveH","weekly"].iter().any(|k|{
        let n=&a[*k];
        n.as_f64().or_else(||text(n).parse().ok()).is_some_and(|v|v>=100.)
    })
}
pub fn choose(b:&V)->V{
    let backup=&b["backup"];
    let cli=text(&b["cli"]);
    if !yes(backup){return json!("primary")}
    if yes(&b["bound"])||!matches!(cli,"codex"|"claude")||backup=="default"||backup==&b["accountId"]{
        return json!("reject")
    }
    let primary=if cli=="codex"&&b["accountId"]=="default"{"auto-codex"}else{text(&b["accountId"])};
    if backup==primary{return json!("reject")}
    if b.get("registered").is_none(){return json!("lookup")}
    if b["registered"]!=true{
        return json!(if yes(&b["validating"]){"reject"}else{"primary"})
    }
    if yes(&b["validating"]){return json!("primary")}
    let Some(usage)=b.get("usage")else{return json!({"read":primary})};
    if usage["usageAvailable"]!=true||yes(&usage["stale"]){return json!("primary")}
    let candidates=rows(&usage["candidates"]);
    if !candidates.iter().find(|a|a["id"]==primary).is_some_and(spent){return json!("primary")}
    let Some(second)=candidates.iter().find(|a|a["id"]==*backup)else{return json!("reject")};
    if second["usable"]!=true||spent(second)||yes(&second["sameAccount"])||yes(&second["creditOnly"]){
        return json!("reject")
    }
    if let Some(r)=b.get("resolved"){
        if &r["accountId"]!=backup||yes(&r["termId"])||yes(&r["sessionId"]){return json!("reject")}
        return json!("accepted")
    }
    json!("fallback")
}

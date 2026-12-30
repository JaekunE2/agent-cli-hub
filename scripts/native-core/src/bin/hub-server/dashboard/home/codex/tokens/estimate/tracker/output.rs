use super::*;
pub(super) fn render(out:&mut V,s:&V,total:f64){
    let budget=basis(s);
    let anchor=s["predictionPercent"].as_f64().or_else(||s["lastUiPercent"].as_f64());
    let increment=(total-s["predictionCostUsd"].as_f64().unwrap_or(n(&s["lastUiCostUsd"]))).max(0.);
    let account=anchor.map(|p|(p+100.*increment/budget).min(100.));
    let raw=100.*total/budget;
    let capped=account.is_some_and(|n|raw>n+1e-9);
    let observed=s["observedCostUsd"].as_f64().map(|c|100.*c/budget);
    let local=observed.zip(anchor);
    let percent=raw.min(account.unwrap_or(100.));
    let points=n(&s["weightPoints"]);
    let details=json!({"scope":"hub-collected-cli","priorUsd":s["priorUsd"],"basisUsd":budget,
        "percent":percent,"rawLocalPercent":raw,"cappedByAccount":capped,"accountPercent":account,
        "observedLocalPercent":local.map(|(p,q)|p.min(q)),
        "observedCappedByAccount":local.is_some_and(|(p,q)|p>q+1e-9),
        "externalPercent":account.filter(|_|!capped).map(|n|(n-percent).max(0.)),
        "accountUsed":anchor,"remainingPercent":account.map(|n|100.-n),
        "remainingUsd":account.map(|n|budget*(100.-n)/100.),
        "calibrationPoints":points,"pendingPoints":s["pendingPoints"],
        "confidence":if points>=40.{"high"}else if points>=10.{"medium"}else{"prior_only"},
        "anchorAt":s["predictionAt"],"incrementUsd":increment,"note":s["note"]});
    if let (Some(obj),V::Object(values))=(out.as_object_mut(),details){obj.extend(values)}
}

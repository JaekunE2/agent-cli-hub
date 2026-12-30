use super::*;
fn count(v:&V)->Option<u64>{v.as_u64().filter(|n|*n<=9_007_199_254_740_991)}
fn safe(v:&V)->Option<&str>{
    let s=text(v);
    (!s.is_empty()&&s.len()<=512&&!s.chars().any(char::is_control)&&
        crate::redaction::clean(s,"")==s).then_some(s)
}
fn limit(v:&V)->V{
    if !v.is_object(){return V::Null}
    json!({"usedPercent":v["usedPercent"].as_f64().filter(|p|(0.0..=100.0).contains(p)),
        "windowDurationMins":count(&v["windowDurationMins"]),"resetsAt":count(&v["resetsAt"])})
}
pub(super) fn clean(v:V)->V{
    let c=&v["rateLimitResetCredits"];
    let tickets=rows(&c["credits"]).iter().take(200).map(|t|json!({
        "creditId":safe(&t["creditId"]),"title":safe(&t["title"]),"expiresAt":count(&t["expiresAt"])
    })).collect::<Vec<_>>();
    let r=&v["rateLimits"];
    json!({"rateLimitResetCredits":{"availableCount":count(&c["availableCount"]),"credits":tickets},
        "rateLimits":{"primary":limit(&r["primary"]),"secondary":limit(&r["secondary"]),"planType":safe(&r["planType"])}})
}

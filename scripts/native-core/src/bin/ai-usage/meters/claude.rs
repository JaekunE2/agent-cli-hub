use super::*;
fn billing(org:&V,en:bool)->V{
    let kind=text(&org["billing_type"]);
    let source=match kind{"stripe_subscription"=>"Stripe","apple_subscription"=>"App Store",
        "google_play_subscription"=>if en{"Play Store"}else{"Play스토어"},_=>kind};
    let mut date=None;
    if let Ok(d)=DateTime::parse_from_rfc3339(text(&org["subscription_created_at"])){
        let start=d.with_timezone(&Utc);
        let now=Utc::now();
        let months=(now.year()-start.year())*12+now.month() as i32-start.month() as i32;
        let n=months.max(0) as u32;
        date=start.checked_add_months(Months::new(n)).filter(|t|*t>now)
            .or_else(||start.checked_add_months(Months::new(n+1))).map(iso);
    }
    if source.is_empty()&&date.is_none(){return V::Null}
    let note=if kind.contains("apple")||kind.contains("google_play"){lang(en,"스토어에서 관리","Managed by store")}else{String::new()};
    json!({"at":date,"label":format!("{source} {}",lang(en,"결제일","Billing date")).trim(),"note":note})
}
pub fn report(u:&V,profile:&V,fallback:&V,en:bool)->V{
    let mut meters=crate::claude_limits::collect(u,&labels(en));
    for m in &mut meters{m["usedPercent"]=json!(num(&m["usedPercent"]).map(pct))}
    let x=&u["extra_usage"];
    if let Some(max)=num(&x["monthly_limit"]).filter(|&v|v>0.&&x["is_enabled"]==true){
        let used=num(&x["used_credits"]).unwrap_or_default();
        meters.push(json!({"name":lang(en,"추가 사용량 (월)","Extra usage (monthly)"),
            "usedPercent":pct(num(&x["utilization"]).unwrap_or(used/max*100.)),
            "detail":format!("{used} / {max} {}",text(&x["currency"])).trim()}))
    }
    let org=&profile["organization"];
    let a=&profile["account"];
    let tier=org["rate_limit_tier"].as_str().unwrap_or_else(||text(&fallback["rateLimitTier"]));
    let plan=if a["has_claude_max"]==true{
        if tier.contains("20x"){"Max 20x"}else if tier.contains("5x"){"Max 5x"}else{"Max"}.to_string()
    }else if a["has_claude_pro"]==true{"Pro".into()}else{text(&fallback["subscriptionType"]).to_uppercase()};
    json!({"plan":plan,"email":a["email"],"meters":meters,"billing":billing(org,en)})
}

use super::*;
pub fn card(mut meters:Vec<V>,u:&V,b:&V,email:&V,legacy:&V,en:bool)->V{
    let at=&u["billingCycleEnd"];
    if let Some(map)=legacy.as_object().filter(|_|meters.is_empty()){
        for (model,v) in map{
            if let Some(max)=num(&v["maxRequestUsage"]).filter(|&n|n>0.){
                let count=num(&v["numRequests"]).unwrap_or_default();
                meters.push(json!({"name":model.clone()+&lang(en," 요청"," requests"),
                    "usedPercent":pct(count/max*100.),"resetsAt":at,
                    "detail":format!("{count} / {max}{}",lang(en,"회"," requests"))}))
            }
        }
    }
    let mut notes=vec![];
    if u["isUnlimited"]==true{notes.push(lang(en,"무제한 요금제","Unlimited plan"))}
    let status=text(&b["subscriptionStatus"]);
    if !status.is_empty()&&status!="active"{notes.push(lang(en,"구독 상태: ","Subscription status: ")+status)}
    if !b["pendingCancellationDate"].is_null(){notes.push(lang(en,"구독 해지 예정","Cancellation scheduled"))}
    let plan=title(b["membershipType"].as_str().unwrap_or_else(||text(&u["membershipType"])));
    let label=if b["isYearlyPlan"]==true{lang(en,"연간 결제일","Annual billing date")}else{lang(en,"월간 결제일","Monthly billing date")};
    let billing=if at.is_null(){V::Null}else{json!({"label":label,"at":at})};
    json!({"plan":plan,"email":email,"meters":meters,"notes":notes,"billing":billing})
}

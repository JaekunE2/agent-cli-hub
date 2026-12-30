use super::*;
fn window(seconds:f64,en:bool)->String{
    let h=seconds/3600.;
    if h<=0.{lang(en,"사용 한도","Usage limit")}
    else if (h-5.).abs()<0.1{lang(en,"5시간 한도","5-hour limit")}
    else if (h-168.).abs()<1.{lang(en,"주간 한도","Weekly limit")}
    else if (h-24.).abs()<0.1{lang(en,"일간 한도","Daily limit")}
    else if h>=24.{format!("{}{}",(h/24.).round(),lang(en,"일 한도","-day limit"))}
    else{format!("{}{}",h.round(),lang(en,"시간 한도","-hour limit"))}
}
pub fn report(u:&V,claims:&V,en:bool)->V{
    let mut meters=vec![];
    let rl=&u["rate_limit"];
    for w in [&rl["primary_window"],&rl["secondary_window"]]{
        if !w.is_object(){continue}
        let time=num(&w["reset_at"]).filter(|&t|t>0.).or_else(||
            num(&w["reset_after_seconds"]).map(|t|Utc::now().timestamp_millis() as f64/1000.+t));
        let name=window(num(&w["limit_window_seconds"]).unwrap_or_default(),en);
        meters.push(json!({"name":format!("Codex {name}"),"usedPercent":num(&w["used_percent"]).map(pct),
            "resetsAt":time.map(stamp)}));
    }
    let mut notes=vec![];
    if rl["limit_reached"]==true{notes.push(lang(en,"한도에 도달했습니다","Limit reached"))}
    let c=&u["credits"];
    if c["unlimited"]==true{notes.push(lang(en,"크레딧 무제한","Unlimited credits"))}
    else if c["has_credits"]==true{
        let bal=num(&c["balance"]).map(|n|grouped(n.round())).unwrap_or_else(||text(&c["balance"]).into());
        notes.push(lang(en,"남은 크레딧: ","Remaining credits: ")+&bal);
    }
    let credit=c["unlimited"]==true||c["has_credits"]==true&&
        (c["balance"].is_null()||num(&c["balance"]).is_some_and(|n|n>0.));
    let auth=&claims["https://api.openai.com/auth"];
    let plan=u["plan_type"].as_str().unwrap_or_else(||text(&auth["chatgpt_plan_type"]));
    json!({"plan":title(plan),"email":claims["email"].as_str().or(u["email"].as_str()),
        "meters":meters,"notes":notes,"codexHasCredits":credit})
}

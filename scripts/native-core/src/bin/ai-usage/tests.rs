use super::*;
mod http;
#[test]
fn limits(){
    let r=meters::codex::report(&json!({"plan_type":"plus","rate_limit":{"primary_window":{
        "used_percent":31.55,"limit_window_seconds":18000,"reset_at":1800000000},
        "secondary_window":{"used_percent":0,"limit_window_seconds":604800},"limit_reached":true},
        "credits":{"has_credits":true,"balance":"0"}}),&V::Null,false);
    assert_eq!(r["meters"][0]["usedPercent"],31.6);
    assert_eq!(r["meters"][1]["name"],"Codex 주간 한도");
    assert_eq!(r["codexHasCredits"],false);
    assert_eq!(r["plan"],"Plus");
    let c=meters::claude::report(&json!({"limits":[{"kind":"weekly_all","percent":0}],
        "seven_day":{"utilization":77},"extra_usage":{"is_enabled":true,"monthly_limit":200,"used_credits":80}}),
        &json!({"account":{"has_claude_max":true},"organization":{"rate_limit_tier":"20x"}}),&V::Null,true);
    assert_eq!(c["plan"],"Max 20x");
    assert_eq!(c["meters"][0]["usedPercent"],0.0);
    assert_eq!(c["meters"][1]["usedPercent"],40.0);
}
#[test]
fn providers(){
    let r=meters::cursor::report(&json!({"individualUsage":{"plan":{"enabled":true,"totalPercentUsed":6.59353,
        "limit":1000,"used":100,"apiPercentUsed":10},"onDemand":{"enabled":true,"used":230}}}),
        &V::Null,&V::Null,&V::Null,false);
    assert_eq!(r["meters"][0]["usedPercent"],6.6);
    assert_eq!(r["meters"][1]["detail"],"$1.00 / $10.00");
    assert_eq!(r["meters"][2]["usedPercent"],V::Null);
    let m=meters::api::meshy(&json!({"balance":"70"}),&json!({"monthlyCredits":100}),false).unwrap();
    assert_eq!(m["meters"][0]["usedPercent"],30.0);
    let g=meters::api::gemini(&json!({"models":[{"supportedGenerationMethods":["generateContent"]},{}]}),true);
    assert_eq!(g["meters"][0]["detail"],"Valid · 1 available models");
    let bill=meters::api::cost(15.0,"usd",Some(25.0),"date".into(),true);
    assert_eq!(bill["meters"][0]["usedPercent"],60.0);
    assert_eq!(cache::ttl("claude-token",true).as_secs(),30);
    assert_eq!(cache::ttl("claude-token",false).as_secs(),300);
}

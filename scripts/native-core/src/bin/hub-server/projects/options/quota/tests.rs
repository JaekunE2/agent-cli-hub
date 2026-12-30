use super::*;

#[test]
fn quota_alias_credits_and_stale_meters(){
    let mut data=json!({"available":true,"generatedAt":chrono::Utc::now().to_rfc3339(),
        "accounts":[
            {"id":"auto-codex","provider":"ChatGPT","ok":true,"email":"one@example.test",
             "notes":["Remaining credits: 3.0"],"meters":[{"name":"5-hour limit","usedPercent":100}]},
            {"id":"other","provider":"ChatGPT","ok":true,"email":"ONE@example.test","notes":["한도에 도달","크레딧 무제한"]},
            {"id":"other","provider":"Claude","ok":true,"email":"one@example.test",
             "meters":[{"name":"주간 (Opus)","usedPercent":100},{"name":"5시간","usedPercent":13}]},
            {"id":"bad","provider":"ChatGPT","ok":false},
            {"id":"old","provider":"ChatGPT","ok":true,"fetchedAt":"2020-02-10T10:00:00Z"}
        ]});
    let snap=Snapshot(feed::parse(&data));
    let first=snap.lookup("codex","__cli__:codex").unwrap();
    let second=snap.lookup("codex","other").unwrap();
    assert!(first.same(&second));
    for account in [&first,&second]{
        let m=account.meter("").unwrap();
        assert!(m.limited()&&m.credits);
        assert!(!account.data.to_string().contains("example.test"));
    }
    let claude=snap.lookup("claude","other").unwrap();
    assert!(!first.same(&claude));
    assert!(claude.meter("opus").unwrap().limited());
    assert_eq!(claude.meter("sonnet").unwrap().used(),Some(13.));
    assert!(snap.lookup("codex","bad").unwrap().meter("").unwrap().failed);
    assert!(snap.lookup("codex","old").is_none());
    data["stale"]=true.into();
    assert!(feed::parse(&data).is_empty());
}
#[test]
fn quota_uses_specific_agy_group_before_family(){
    let data=json!({"groups":[
        {"name":"Gemini","fiveH":0},
        {"models":"Gemini 4 Neon, Test","weekly":100},
        {"name":"3P","fiveH":87,"weekly":23}
    ]});
    let m=|model|agy::read(&data,model).and_then(|r|r.used());
    assert_eq!(m("gemini-4-neon-high"),Some(100.));
    assert_eq!(m("claude-next"),Some(87.));
    assert_eq!(m("unmatched"),None);
    assert_eq!(m(""),Some(0.));
}

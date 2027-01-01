use super::*;

#[test]
fn remote_usage_filters_fields_and_preserves_distinct_accounts(){
    let mut a=json!({"id":"opaque-fixture-one","provider":"ChatGPT","label":"ChatGPT / Codex (이 PC)",
        "email":"hana@example.test","plan":"Plus","ok":true,"live":true,"authPath":"C:\\private\\file",
        "billing":{"label":"private"},"notes":["private"],"source":"private",
        "meters":[{"name":"5시간 한도","detail":"private","usedPercent":25,"resetsAt":"2026-12-12T00:00:00Z"}]});
    let mut b=a.clone();
    b["id"]=json!("opaque-fixture-two");
    b["label"]=json!("Team 2");
    let mut bad=json!({"provider":"Claude","id":"opaque-fixture-three","plan":"Bearer private",
        "label":"Team 3","fetchedAt":"private","meters":[{"name":"/private/data","resetsAt":"private"}]});
    bad["error"]=json!("private");
    a["error"]=json!("private");
    let out=view(&json!({"available":true,"generatedAt":"private","accounts":[a,b,bad],"error":"private"}));
    let list=out["accounts"].as_array().unwrap();
    assert_eq!(list.len(),3);
    assert_eq!(list[0]["id"],remote_id("codex","opaque-fixture-one"));
    assert_ne!(list[0]["id"],list[1]["id"]);
    assert_eq!(list[0]["label"],"hana");
    assert_eq!(list[0]["plan"],"Plus");
    assert_eq!(list[1]["label"],"Team 2");
    assert_eq!(list[0]["meters"][0]["usedPercent"],25.);
    assert_eq!(list[0]["meters"][0]["resetsAt"],"2026-12-12T00:00:00Z");
    for no in ["private","@","example.test","\"email\"","authPath","billing","notes"]{
        assert!(!out.to_string().contains(no));
    }
}

#[test]
fn remote_usage_separates_google_login_and_api_registration(){
    let out=view(&json!({"available":true,"accounts":[
        {"provider":"Antigravity","id":"agy-cli","email":"Hana@example.test","label":"Antigravity IDE / CLI"},
        {"provider":"Gemini","id":"api-one","label":"Studio","plan":"API 키"}]}));
    let rows=out["accounts"].as_array().unwrap();
    assert_eq!(rows[0]["id"],remote_id("agy","agyswap:hana@example.test"));
    assert_eq!(rows[1]["id"],remote_id("agy","api-one"));
    assert_ne!(rows[0]["id"],rows[1]["id"]);
    assert_eq!(rows[1]["label"],"Studio");
    assert_eq!(rows[1]["plan"],"API 키");
    assert!(!out.to_string().contains('@'));
}

use super::*;

#[test]
fn github_and_registry_addresses(){
    assert_eq!(source("https://github.com/Team/"),Some(json!({"owner":"team"})));
    assert_eq!(source("Team/Tool.git"),Some(json!({"repo":"team/tool"})));
    assert_eq!(source("https://github.com/Team/Tool/blob/main/catalog.json"),
        Some(json!({"url":"https://raw.githubusercontent.com/Team/Tool/main/catalog.json"})));
    assert_eq!(source("http://localhost:9001/list/"),Some(json!({"url":"http://localhost:9001/list"})));
    for bad in ["https://u:p@example.org","http://remote.test","https://store.test/?a","file://server/share","../app"]{
        assert_eq!(source(bad),None)
    }
}

#[test]
fn adapters_skip_nonportable_entries(){
    let items=json!({"items":["some/app",{"repo":"bad/path","draft":true},
        {"repo":"org/app","path":"../dir"},{"repo":"file:///C:/app"},{"dir":"child"}]});
    let found=entries(&json!({"adapter":"items"}),&items,None).unwrap();
    assert_eq!(found.len(),1);
    assert_eq!(found[0]["key"],"some/app");
    assert!(entries(&json!({"adapter":"array"}),&items,None).is_none());
    let github=json!([{"full_name":"Team/App","name":"이름","topics":["one","two"]}]);
    let found=entries(&json!({"adapter":"github"}),&github,None).unwrap();
    assert_eq!(found[0]["tags"],json!(["one","two"]));
    assert_eq!(found[0]["repo"],"team/app");
}

#[test]
fn local_manifest_and_icon(){
    let dir=tempfile::tempdir().unwrap();
    let app=dir.path().join("One app");
    std::fs::create_dir(&app).unwrap();
    let manifest=json!({"name":"로컬","store":{"icon":"icon.png","screenshots":["screenshots/a.jpg","../oops.png"]}});
    std::fs::write(app.join("app.json"),manifest.to_string()).unwrap();
    let data=json!({"apps":[{"dir":"One app"}]});
    let rows=entries(&json!({}),&data,Some(dir.path())).unwrap();
    assert_eq!(rows[0]["name"],"로컬");
    assert!(text(&rows[0]["icon"]).contains("one%20app&file=icon.png"));
    assert_eq!(rows[0]["screenshots"].as_array().unwrap().len(),1);
    assert!(entries(&json!({"url":"https://registry.test"}),&data,Some(dir.path())).unwrap().is_empty());
}

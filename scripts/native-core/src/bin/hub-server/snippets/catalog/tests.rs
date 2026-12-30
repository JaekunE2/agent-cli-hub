use super::*;
#[test]
fn vault_names(){
    for n in ["", "nul.txt","COM1",".system","builtin","..","../../a","/test","C:dir","constructor","bad.", " a"]{
        assert!(!valid(n))
    }
    assert!(valid("검사-코드_1"));
}
#[test]
fn masked_servers(){
    let raw=json!({"url":"https://example.invalid/mcp?token=private","headers":{"Auth":"private"},
        "bearer_token":"private","env":{"X":"private"},"args":["--token","private","--limit=2"]});
    let data=mcp::public("demo",&raw,"");
    assert!(!data.to_string().contains("private"));
    assert_eq!(data["hasBearerToken"],true);
    assert_eq!(data["args"][2],"--limit=2");
    let other=json!({"url":raw["url"],"headers":{"Auth":"private","Authorization":"Bearer private"}});
    assert_eq!(mcp::endpoint(&raw),mcp::endpoint(&other));
}
#[test]
fn skill_headers(){
    let info=frontmatter::parse("---\r\nname: demo\r\ndescription: >-\r\n  line1\r\n  line2\r\nuser-invocable: false\r\n---\r\n");
    assert!(info.hidden);
    assert_eq!(info.description,"line1 line2");
    assert_eq!(info.name,"demo");
}

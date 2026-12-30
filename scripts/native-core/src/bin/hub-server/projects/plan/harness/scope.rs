use super::*;
pub(in crate::projects) fn task_role(t:&V)->&str{
    for key in ["role","kind"]{
        if let id@("plan"|"dev"|"test"|"review"|"merge"|"ops")=text(&t[key]){return id}
    }
    "dev"
}
pub(in crate::projects) fn instruction(p:&V,t:&V)->Option<String>{
    let (_,v)=load()?;
    let id=task_role(t);
    let r=&v["roles"][id];
    let agent=[&t["apiExecution"],t,p].into_iter().map(|a|text(&a["agent"])).find(|a|!a.is_empty()).unwrap_or("codex");
    let mut rules=format!("[역할 · {}]\n{}",text(&r["label"]),text(&r["template"]));
    if r["readOnly"]==true{rules.push_str("\n읽기 전용입니다. 파일을 수정하지 마세요.")}
    if let Some(globs)=r["writableGlobs"].as_str().filter(|s|!s.is_empty()){
        rules.push_str(&format!("\n역할에 허용된 경로는 {globs}입니다."))
    }
    if let Some(adapter)=v["adapters"][agent]["rules"].as_str(){rules.push('\n');rules.push_str(adapter)}
    Some(rules)
}
pub(in crate::projects) fn allowed(role:&V,paths:&[V])->bool{
    if paths.is_empty(){return true}
    if role["readOnly"]==true{return false}
    let patterns=text(&role["writableGlobs"]).split([',','\n']).map(str::trim)
        .filter(|s|!s.is_empty()).map(|s|{
            let raw=regex::escape(&s.replace('\\',"/")).replace(r"\*\*","\0")
                .replace(r"\*","[^/]*").replace('\0',".*");
            regex::Regex::new(&format!("(?i)^{raw}$"))
        }).collect::<std::result::Result<Vec<_>,_>>();
    patterns.is_ok_and(|rules|rules.is_empty()||paths.iter().all(|x|{
        let file=text(x).replace('\\',"/");
        rules.iter().any(|re|re.is_match(&file))
    }))
}
#[test]
fn read_only_and_glob_restrictions(){
    let a=vec![json!("src/main.rs")];
    assert!(!allowed(&json!({"readOnly":true}),&a));
    assert!(allowed(&json!({"writableGlobs":"src/*.rs,tests/**"}),&a));
    assert!(!allowed(&json!({"writableGlobs":"*.rs"}),&a));
    assert!(allowed(&json!({"writableGlobs":"src/**"}),&[json!("src/a/b")]));
}

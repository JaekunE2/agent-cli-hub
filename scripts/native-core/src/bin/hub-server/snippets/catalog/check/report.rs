use super::*;
fn items(v:&V)->impl Iterator<Item=&V>{v.as_array().into_iter().flatten()}
fn short(v:&V,key:&str)->String{
    crate::redaction::clean(s(v,key),"").chars().take(200).collect()
}
pub fn parse(v:&V)->R<V>{
    if !v["results"].is_array()||!v["overall_status"].is_string(){return Err(OFFLINE)}
    let mut profiles=vec![];
    let mut checks=vec![];
    let mut findings=vec![];
    for row in items(&v["results"]){
        checks.push(json!({"name":short(row,"validator"),"status":short(row,"status")}));
        if row["validator"]=="Harness Compatibility"{
            for detail in items(&row["success_details"]){
                profiles.extend(items(&detail["metadata"]["harnesses"]).filter_map(V::as_str));
            }
        }
        findings.extend(items(&row["findings"]));
    }
    let profiles=profiles.iter().map(|n|{
        let notes:Vec<_>=findings.iter().filter(|f|f["metadata"]["harness"].as_str()==Some(*n))
            .map(|f|short(&f["metadata"],"effect")).filter(|s|!s.is_empty()).collect();
        json!({"name":crate::redaction::clean(n,""),"notes":notes})
    }).collect::<Vec<_>>();
    let issues:Vec<_>=findings.iter().filter(|f|f["metadata"]["harness"].is_null()).map(|f|{
        let hint=if matches!(s(f,"category").to_ascii_lowercase().as_str(),"quality"|"schema"){
            short(f,"suggestion")
        }else{String::new()};
        json!({"level":short(f,"severity"),"rule":short(f,if s(f,"check_name").is_empty(){"category"}else{"check_name"}),
            "line":f["line_number"].as_u64(),"hint":hint})
    }).collect();
    Ok(json!({"checks":checks,"profiles":profiles,"issues":issues,"status":short(v,"overall_status"),
        "score":v["quality_summary"][0]["overall_score"],"errors":v["total_errors"].as_u64().unwrap_or(0),
        "warnings":v["total_warnings"].as_u64().unwrap_or(0),
        "missing":items(&v["incomplete_scans"]).map(|v|crate::redaction::clean(v.as_str().unwrap_or("검사 미완료"),"")).collect::<Vec<_>>()}))
}

pub(super) fn supply(report:&mut V,local:&V)->R<()>{
    let issues=items(&local["issues"]).filter(|v|s(v,"rule").starts_with("supply_chain_")).collect::<Vec<_>>();
    let count=issues.len() as u64;
    if count!=0{
        report["status"]=json!("failed");
        report["errors"]=json!(report["errors"].as_u64().unwrap_or(0)+count);
        report["issues"].as_array_mut().ok_or(IO)?.extend(issues.into_iter().cloned());
    }
    report["checks"].as_array_mut().ok_or(IO)?.push(json!({"name":"공급망 정적 검사",
        "status":if count==0{"passed"}else{"failed"}}));
    Ok(())
}

#[test]
fn evaluator_result(){
    let source=json!({"overall_status":"failed","quality_summary":[{"overall_score":81}],
        "total_errors":1,"total_warnings":2,"incomplete_scans":[],"results":[
        {"validator":"Harness Compatibility","status":"warning","success_details":[{"metadata":{"harnesses":["cli"]}}],
            "findings":[{"metadata":{"harness":"cli","effect":"ignored"}}]},
        {"validator":"Schema","status":"failed","findings":[
            {"severity":"high","category":"SCHEMA","line_number":2,"suggestion":"add name"},
            {"severity":"info","category":"SECURITY","suggestion":"do not display"}]}]});
    let row=parse(&source).unwrap();
    assert_eq!(row["score"],81);
    assert_eq!(row["profiles"][0]["notes"][0],"ignored");
    assert_eq!(row["issues"][0]["hint"],"add name");
    assert_eq!(row["issues"][1]["hint"],"");
    assert!(parse(&json!({})).is_err());
}

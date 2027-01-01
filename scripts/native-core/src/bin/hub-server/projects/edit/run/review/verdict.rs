use super::*;
fn verdict(v:&V)->bool{matches!(text(&v["verdict"]),"APPROVE"|"REJECT"|"UNVERIFIED")&&
    !text(&v["reason"]).trim().is_empty()}
fn clipped(v:&V,token:&str,n:usize)->V{
    json!(crate::redaction::clean(text(v).trim(),token).chars().take(n).collect::<String>())
}
pub(super) fn apply(items:&mut [V],part:&[usize],result:V,token:&str)->Option<V>{
    let checks=result["checks"].as_array()?;
    if !verdict(&result)||checks.len()!=part.len(){return None}
    let matched=part.iter().map(|&k|checks.iter()
        .find(|r|r["id"]==items[k]["id"]&&verdict(r))).collect::<Option<Vec<_>>>()?;
    let reusable=result["verdict"]=="APPROVE"||matched.iter().any(|v|v["verdict"]=="REJECT");
    for (&k,row) in part.iter().zip(matched){
        let v=&mut items[k];
        v["verdict"]=row["verdict"].clone();
        v["reason"]=clipped(&row["reason"],token,300);
        v["finishedAt"]=json!(now());
        v["reusable"]=json!(reusable&&row["verdict"]=="APPROVE"&&v["fingerprint"].is_string());
    }
    Some(json!({"verdict":result["verdict"],"reason":clipped(&result["reason"],token,1500)}))
}
pub(super) fn merge(items:&[V],results:&[V])->V{
    let failures=items.iter().chain(results).filter(|v|v["verdict"]!="APPROVE").collect::<Vec<_>>();
    let label=if failures.is_empty(){"APPROVE"}else if failures.iter().any(|v|v["verdict"]=="REJECT"){"REJECT"}else{"UNVERIFIED"};
    let source=if failures.is_empty(){if results.is_empty(){items}else{results}.iter().collect()}else{failures};
    let summary=source.iter().map(|v|if let Some(id)=v["id"].as_u64(){
        format!("#{id} {}",text(&v["reason"]))
    }else{text(&v["reason"]).to_owned()}).collect::<Vec<_>>().join("\n");
    json!({"verdict":label,"reason":summary.chars().take(1500).collect::<String>()})
}
#[test]
fn approval_requires_every_check_and_reason(){
    assert!(apply(&mut [],&[],json!({"verdict":"APPROVE","reason":"ok"}),"").is_none());
    let mut list=vec![json!({"id":1}),json!({"id":2})];
    let row=json!({"id":1,"verdict":"APPROVE","reason":"ok"});
    let mut v=json!({"verdict":"APPROVE","reason":"all","checks":[row,row]});
    assert!(apply(&mut list,&[0,1],v.clone(),"").is_none());
    v["checks"][1]["id"]=json!(2);
    v["checks"][1]["verdict"]=json!("UNVERIFIED");
    let res=apply(&mut list,&[0,1],v,"").unwrap();
    assert_eq!(merge(&list,&[res])["verdict"],"UNVERIFIED")
}

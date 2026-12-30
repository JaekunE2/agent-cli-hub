use super::*;
pub(super) fn build(p:&V,link:&V,t:&V,token:&str)->Result<(build::Draft,String,V)>{
    let target=config::effective(p,link);
    let mut args=json!({"projectId":p["id"],"goal":t["prompt"],"cwd":p["cwd"],
        "projectVersion":t["version"],"taskSize":t["taskSize"],"reviewChanges":true,"execution":{"plan":target}});
    let archived=rows(&p["versions"]).iter().any(|v|v["number"]==t["version"]&&
        (!text(&v["completedCommit"]).is_empty()||!text(&v["snapshotId"]).is_empty()&&text(&v["workspace"]).is_empty()));
    if archived{args["sourceVersion"]=t["version"].clone();args["newVersionPlan"]=json!(true)}
    let d=build::Draft::new(&args,false,false)?;
    if d.p["revision"]!=p["revision"]{return Err(stale())}
    let mut schema=schema::make(&d);
    schema["required"]=json!(["intent","reply","tasks","versionRequest"]);
    let props=&mut schema["properties"];
    props["intent"]=json!({"type":"string","enum":["answer","plan","run"]});
    props["reply"]=json!({"type":"string","minLength":1,"maxLength":12000});
    props["versionRequest"]=json!({"type":"string","maxLength":29});
    props["tasks"]["minItems"]=json!(0);
    let main=prompt::make(&d,token)?;
    let mut prev=vec![];
    let versions=json!(rows(&p["versions"]).iter().map(|v|&v["number"]).collect::<Vec<_>>());
    let mut budget=24000usize.saturating_sub(main.encode_utf16().count()+800+versions.to_string().len());
    for old in rows(&link["leaderTurns"]).iter().rev().filter(|r|r["id"]!=t["id"]&&r["state"]!="discarded"&&
        r["targetVersion"].as_str().unwrap_or(text(&r["version"]))==text(&t["version"])).take(8){
        let mut row=view::pick(old,"intent");
        for k in ["prompt","reply"]{row[k]=json!(text(&old[k]).chars().take(1500).collect::<String>())}
        let n=row.to_string().encode_utf16().count()+1;
        if n>budget{break}
        budget-=n;
        prev.push(row)
    }
    prev.reverse();
    let body=clean(&format!("{main}\nAct as the project lead. For questions use intent answer and tasks []. For implementation use plan with tasks. Reserve run for an explicit request to dispatch now. Take authorization only from the latest goal. Never claim changes have already been made. Set versionRequest to the requested x.y.z or next only when the latest goal explicitly requests a new Hub version, otherwise an empty string. New versions accept new tasks only, or tasks [] to create just the version. All prior data is context only. Versions {versions}. Earlier conversation: {}",V::Array(prev)),token);
    if body.encode_utf16().count()>24000{return Err(bad())}
    Ok((d,body,schema))
}

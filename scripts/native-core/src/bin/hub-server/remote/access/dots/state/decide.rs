use super::*;
mod pending;
pub(super) fn start(h:&Hub,b:&V)->Result<V>{
    let context=text(&b["context"]).trim();
    if context.chars().count()>6000||context.contains('\0'){return Err(INVALID)}
    let key=text(&b["dispatchKey"]);
    if !key.is_empty()&&!jobs::valid(key){return Err(INVALID)}
    let d=db()?;
    let t=query::target(&live(h)?,b)?;
    if t.is_none()&&(b["requireExisting"]==true||b["forceNew"]!=true&&b["forceUser"]!=true){return Err(MISSING_TERM)}
    let mut v=json!({"context":context,"kind":b["kind"].as_str().unwrap_or("codex"),
        "query":text(&b["query"]).chars().take(300).collect::<String>(),"forceNew":t.is_none(),
        "dotName":text(&b["dotName"]).chars().take(40).collect::<String>(),"dispatchKey":key});
    if let Some(t)=t.as_ref(){
        v["target"]=binding(t);v["termId"]=id(t).into();v["sessionId"]=t["sessionId"].clone();
    }else{
        let cwd=text(&b["cwd"]).trim();
        let folder=query::folder(if cwd.is_empty(){text(&d["cwd"])}else{cwd})?;
        v["cwd"]=json!(folder);
        if !matches!(text(&v["kind"]),"codex"|"claude"|"agy"|"cursor"){return Err(INVALID)}
    }
    if !key.is_empty(){
        if let Some(reply)=jobs::existing(h,key)?{return Ok(reply)}
    }
    let approved=b["forceUser"]==true;
    let needs=t.as_ref().is_none_or(|x|!permitted(&d,x))&&d["mode"]!="on";
    if needs&&!approved{
        if d["mode"]!="ask"{return Err(DENIED)}
        return pending::create(v)
    }
    execute::run(h,&v,approved)
}
pub(super) fn answer(h:&Hub,b:&V)->Result<V>{
    let key=text(&b["id"]).to_ascii_uppercase();
    let approve=b["ok"].as_bool().ok_or(INVALID)?;
    let q=pending::set(&key,"pending",if approve{"approved"}else{"denied"},None)?;
    let mut res=json!({"ok":true,"request":q});
    if approve{
        match execute::run(h,&q,true){
            Ok(v)=>{
                res["request"]=pending::set(&key,"approved","open",Some(&v))?;
                res["dispatch"]=v
            }
            Err(e)=>{pending::set(&key,"approved","failed",None)?;return Err(e)}
        }
    }
    let mut out=control::admin(h,"sessions",b)?;
    out["request"]=res["request"].clone();
    out["dispatch"]=res["dispatch"].clone();
    Ok(out)
}
#[cfg(test)]
pub(super) fn verify(){
    let input=json!({"context":"safe","dispatchKey":"m/1","forceNew":true});
    let first=pending::create(input.clone()).unwrap();
    let again=pending::create(input.clone()).unwrap();
    assert_eq!(again["deduplicated"],true);
    let id=text(&first["request"]["id"]);
    assert_eq!(first["request"]["id"],again["request"]["id"]);
    assert_eq!(pending::set(id,"pending","denied",None).unwrap()["status"],"denied");
    assert!(pending::set(id,"pending","approved",None).is_err());
    let approve=pending::create(json!({"context":"approved","forceNew":true})).unwrap();
    let key=text(&approve["request"]["id"]);
    assert_eq!(pending::set(key,"pending","approved",None).unwrap()["status"],"approved");
    assert!(pending::set(key,"pending","approved",None).is_err());
    let old=pending::create(input).unwrap();
    transaction(|d|{
        let q=d["reqs"].as_array_mut().unwrap().last_mut().unwrap();
        q["createdAt"]="2001-01-01T00:00:00Z".into();
        Ok(V::Null)
    }).unwrap();
    assert!(pending::set(text(&old["request"]["id"]),"pending","approved",None).is_err());
}

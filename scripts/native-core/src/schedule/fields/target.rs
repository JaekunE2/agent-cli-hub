use super::*;
pub fn parse(t:&V,out:&mut V)->std::result::Result<V,Problem>{
    let bad=("INVALID_TARGET","Invalid schedule target");
    if t.get("appId").is_some()||t.get("actionId").is_some(){
        if !valid(&t["appId"],48)||!valid(&t["actionId"],128)||t.as_object().unwrap().len()!=2{
            return Err(bad)
        }
        out["prompt"]=json!("");
        return Ok(json!({"appId":text(&t["appId"]).trim(),"actionId":text(&t["actionId"]).trim()}))
    }
    if !valid(&out["prompt"],16000){return Err(("INVALID_SCHEDULE","A prompt is required for session schedules"))}
    for (k,n) in [("projectId",128),("version",128),("sessionId",128),("termId",32),("sessionLabel",140),("cwd",4096)]{
        if !t[k].is_null()&&!valid(&t[k],n){return Err(bad)}
    }
    let session=!t["sessionId"].is_null()||!t["termId"].is_null();
    if !session&&t["cwd"].is_null()&&(t["projectId"].is_null()||t["version"].is_null()){return Err(bad)}
    if !t["taskId"].is_null()&&!input::uuid(text(&t["taskId"])){return Err(bad)}
    let cli=if t["cli"].is_null(){"codex"}else{text(&t["cli"])};
    let account=if t["accountId"].is_null(){json!("default")}else{t["accountId"].clone()};
    if !(matches!(cli,"codex"|"claude"|"agy"|"local")||session&&matches!(cli,"cursor"|"gemini"))||!valid(&account,128){
        return Err(("CAPABILITY_UNSUPPORTED","Unsupported schedule CLI or account"))
    }
    let mut dest=json!({"projectId":t["projectId"],"version":t["version"],"taskId":t["taskId"],
        "cli":cli,"accountId":account,"referenceDirs":[]});
    if !t["referenceDirs"].is_null(){
        if !t["referenceDirs"].as_array().is_some_and(|a|a.iter().all(|s|valid(s,4096))){return Err(bad)}
        dest["referenceDirs"]=t["referenceDirs"].clone();
    }
    for k in ["cwd","sessionId","termId","sessionLabel"]{
        if !t[k].is_null(){dest[k]=json!(text(&t[k]).trim())}
    }
    for k in ["model","effort","fallbackAccountId"]{
        if let Some(v)=t.get(k){
            if !valid(v,128)||k=="fallbackAccountId"&&(session||!matches!(cli,"codex"|"claude")||v=="default"||*v==account){
                return Err(bad)
            }
            dest[k]=v.clone()
        }
    }
    Ok(dest)
}

use super::*;
pub(in crate::projects::compare) fn output(scope:&Scope,v:&V,remote:bool,catalog:&V)->Checked<V>{
    let mut out=json!({"options":[]});
    if !remote{
        out["options"]=catalog["options"].clone();
        if scope.query.contains_key("tests"){
            out["accounts"]=catalog["accounts"].clone();
            out["tests"]=repo::test_files(Path::new(&scope.cwd),None).ok_or_else(bad)?["files"].take();
            out["previewSetup"]=json!({"ready":crate::browser::executable().is_some()});
        }
    }
    if v.is_null(){
        if !remote{
            if let Some(item)=recover::history().iter().find(|r|r["status"]=="pass"&&r["kind"]=="behavior"&&
                r["project"]==scope.project&&r["task"]==scope.task&&r.get("candidateId").is_none()){
                out["preferredPath"]=item["path"].clone();
            }
        }
        return Ok(out)
    }
    let mut body=pick(v,"id state applied");
    if !remote{body["path"]=v["path"].clone();body["screen"]=v["screen"].clone()}
    if !scope.matches(v)||v["native"]!=1{body["state"]=json!("interrupted")}
    let mut items=Vec::new();
    for (i,row) in rows(&v["candidates"]).iter().enumerate(){
        if !crate::schedule::input::uuid(s(&row["id"])){return Err(stale())}
        let mut visible=pick(row,"id state check fileCount");
        if !remote{
            visible=pick(row,"id label state check fileCount commit agentId accountId evidenceId error testSummary repairOf");
            if v["native"]==1{
                for k in ["files","refinement","combined","screen"]{
                    if let Some(val)=row.get(k){visible[k]=val.clone()}
                }
            }else{
                visible.as_object_mut().unwrap().remove("commit");
            }
        }else{visible["label"]=json!(format!("후보 {}",i+1))}
        items.push(visible)
    }
    body["candidates"]=V::Array(items);
    out["run"]=body;
    Ok(out)
}

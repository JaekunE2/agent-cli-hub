use super::*;

pub(super) fn missing(out:&mut V,name:&str){
    out["missing"].as_array_mut().unwrap().push(json!(name));
    if out["status"]=="passed"{out["status"]=json!("incomplete")}
}

pub(super) fn combine(out:&mut V,other:V){
    let a=out["score"].as_i64().unwrap_or(0);
    let b=other["score"].as_f64().filter(|v|(0.0..=100.0).contains(v));
    let label=if out["engine"]=="creator"{"skill-creator + 로컬"}else{"로컬"};
    out["profiles"].as_array_mut().unwrap().push(json!({
        "name":label,"notes":[format!("{a}점")]
    }));
    if let Some(score)=b{
        out["profiles"].as_array_mut().unwrap().push(json!({
            "name":"NVIDIA SkillEvaluator","notes":[format!("{score}점")]
        }));
        if score<a as f64{out["score"]=other["score"].clone()}
    }else{missing(out,"NVIDIA 점수")}
    for key in ["checks","profiles","missing","issues"]{
        if let Some(items)=other[key].as_array(){
            out[key].as_array_mut().unwrap().extend(items.iter().cloned());
        }
    }
    for key in ["errors","warnings"]{
        out[key]=json!(out[key].as_u64().unwrap_or(0)+other[key].as_u64().unwrap_or(0));
    }
    if other["status"]=="failed"||out["errors"]!=0{out["status"]=json!("failed")}
    else if out["status"]=="passed"&&(other["status"]!="passed"||out["missing"]!=json!([])){
        out["status"]=json!("incomplete")
    }
}

#[test]
#[ignore="requires installed skill-creator and offline NVIDIA SkillEvaluator"]
fn installed_merged(){
    let root=tempfile::tempdir().unwrap();
    let path=root.path().join("skills/demo");
    fs::create_dir_all(&path).unwrap();
    let md="---\nname: demo\ndescription: Use when validating a simple demo skill.\n---\n# Demo\n\nRead the input and summarize the findings.";
    let row=one(root.path(),Path::new("demo"),Some(md),false,false,"merged",&V::Null).unwrap();
    let check=&row["check"];
    assert_eq!(check["missing"],json!([]),"{check}");
    assert!(check["score"].is_number());
    for label in ["skill-creator + 로컬","NVIDIA SkillEvaluator"]{
        assert!(check["profiles"].as_array().unwrap().iter().any(|p|p["name"]==label),"{check}");
    }
}

#[test]
fn conservative_score(){
    let mut a=json!({"score":88,"status":"passed","profiles":[],"checks":[],"issues":[],
        "errors":0,"warnings":1,"missing":[]});
    missing(&mut a,"skill-creator");
    assert_eq!(a["status"],"incomplete");
    combine(&mut a,json!({"score":74,"status":"failed","warnings":2,"errors":1,"issues":[{}]}));
    assert_eq!(a["score"],74);
    assert_eq!(a["warnings"],3);
    assert_eq!(a["status"],"failed");
    assert_eq!(a["issues"][0],json!({}));
    assert_eq!(a["missing"][0],"skill-creator");
}

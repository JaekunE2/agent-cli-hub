use super::*;

// Never pass field values, selectors, filenames or page content to a skill.
pub(super) fn steps(recipe:&V,report:&V)->Option<Vec<String>>{
    if !reusable(recipe)||report["passed"]!=true||!report["replayOf"].is_null(){return None}
    let [desktop,mobile]=rows(&report["devices"]) else{return None};
    if desktop["device"]!="desktop"||desktop["width"]!=1280||
        mobile["device"]!="mobile"||mobile["width"]!=390{return None}
    let actions=rows(&recipe["actions"]);
    if actions.is_empty(){return None}
    actions.iter().map(|step|match text(&step["type"]){
        "click"=>Some("click".to_owned()),
        "fill"=>Some("fill".to_owned()),
        _=>None,
    }).collect()
}

#[cfg(test)]
#[test]
fn only_verified_preview_operations_cross_the_boundary(){
    let mut report=json!({"passed":true,"devices":[
        {"device":"desktop","width":1280},{"device":"mobile","width":390}
    ]});
    let mut recipe=json!({"expected":"private","actions":[
        {"type":"click","selector":"#private"},
        {"type":"fill","text":"private"},
        {"type":"click","selector":"#submit"}
    ]});
    assert_eq!(steps(&recipe,&report).unwrap(),["click","fill","click"]);
    for key in ["candidate","styled","assisted"]{
        let mut blocked=recipe.clone();
        blocked[key]=true.into();
        assert!(steps(&blocked,&report).is_none());
    }
    for (key,value) in [("passed",json!(false)),("replayOf",json!("previous"))]{
        let mut blocked=report.clone();
        blocked[key]=value;
        assert!(steps(&recipe,&blocked).is_none());
    }
    recipe["actions"][1]["type"]="other".into();
    assert!(steps(&recipe,&report).is_none());
    recipe["actions"]=json!([]);
    assert!(steps(&recipe,&report).is_none());
    recipe["actions"]=json!([{"type":"click"}]);
    report["devices"][1]["width"]=1280.into();
    assert!(steps(&recipe,&report).is_none());
    report["devices"].as_array_mut().unwrap().pop();
    assert!(steps(&recipe,&report).is_none());
}

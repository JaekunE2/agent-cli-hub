use super::*;
#[test]
fn private_model_selection_and_action_scope(){
    let cfg=json!({"backend":"sample","backends":{"sample":{"kind":"ollama","url":"http://127.0.0.1:9102","model":"tiny"}}});
    let set=models::catalog(&cfg,&json!({}));
    assert_eq!(models::choose(&set,&cfg,&json!({}),false).unwrap()["model"],"tiny");
    assert!(models::choose(&set,&cfg,&json!({"backend":"codex"}),false).is_err());
    assert!(models::choose(&set,&cfg,&json!({"model":"--system"}),false).is_err());
    assert!(models::choose(&set,&cfg,&json!({"model":"tiny"}),true).is_err());
    let cfg=json!({"allowExternal":true});
    let req=json!({"backend":"codex","confirmExternal":true});
    assert!(models::choose(&set,&cfg,&req,false).is_ok());
    assert!(models::choose(&set,&cfg,&req,true).is_err());
    let o=json!({"elements":[{"i":9,"text":"설정","clickable":true,"x":12,"y":12,"bounds":[1,1,60,60]}]});
    let mut a=json!({"action":"tap","i":9,"risk":"none","label":"설정"});
    assert!(execute::validate(&o,&a).is_ok());
    a["risk"]="unclear".into();
    assert!(execute::validate(&o,&a).is_err());
    a["risk"]="none".into();a["i"]=V::Null;
    assert!(execute::validate(&o,&a).is_err());
    a["action"]="launch".into();
    assert!(execute::validate(&o,&a).is_err());
}

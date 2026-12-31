use super::*;
use std::sync::LazyLock;

pub(super) fn settings(app:&V,out:&mut V){
    let (fields,values)=describe::display(app,app,&app["storeSource"]);
    out["settings"]=V::Array(fields);
    out["env"]=values;
    let raw=text(&app["entryUrl"]);
    if raw.len()>8192{return}
    static VAR:LazyLock<regex::Regex>=LazyLock::new(||regex::Regex::new(r"\{\{([a-zA-Z0-9_.-]+)\}\}").unwrap());
    let mut missing=false;
    let url=VAR.replace_all(raw,|m:&regex::Captures|{
        let key=&m[1];
        if let Some(v)=out["env"][key].as_str(){v.to_owned()}else{missing=true;String::new()}
    });
    if !missing&&reqwest::Url::parse(&url).is_ok_and(|u|matches!(u.scheme(),"http"|"https")
        &&u.username().is_empty()&&u.password().is_none()&&u.query().is_none()&&u.fragment().is_none()){
        out["viewUrl"]=json!(url);
        out["entryUrl"]=json!(raw);
    }
    if app["id"]=="ai-relay"||app["storeSource"]["manifestId"]=="ai-relay"&&app["type"]=="url"
        &&raw.trim_end_matches('/')=="http://127.0.0.1:4792"{out["aiRelay"]=json!(true)}
}

#[test]
fn text_port_is_resolved_without_exposing_other_fields(){
    let mut app=json!({"settings":[{"key":"APP_PORT","type":"text","default":"4788"},
        {"key":"EXTRA","type":"text"},{"key":"SECRET_PORT","type":"text","default":"5555"}],
        "env":{"EXTRA":"private"},"entryUrl":"http://127.0.0.1:{{APP_PORT}}/"});
    let mut out=json!({});
    settings(&app,&mut out);
    assert_eq!(out["viewUrl"],"http://127.0.0.1:4788/");
    assert_eq!(out["env"],json!({"APP_PORT":"4788"}));
    for invalid in ["0","70000","1234/x","12@host",""]{
        app["env"]["APP_PORT"]=json!(invalid);
        let mut out=json!({});
        settings(&app,&mut out);
        assert!(out.get("viewUrl").is_none());
    }
}

pub(super) fn summary(app:&V,runs:&V,outputs:bool)->V{
    let mut item=public(app,runs);
    if outputs{
        match outputs::list(app){
            Ok(files)=>{
                let last=&item["latestRun"];
                if last["status"]=="ok"{
                    let name=rows(&runs[text(&app["id"])]).iter()
                        .find(|r|runs::matches_app(r,text(&app["id"]))&&r["runId"]==last["runId"])
                        .map(|r|text(&r["outputView"])).unwrap_or_default();
                    if !name.is_empty()&&rows(&files["views"]).iter().any(|v|v["name"]==name){
                        item["latestRun"]["outputView"]=json!(name);
                    }
                }
                item["latestView"]=files["views"][0].clone();
                item["latestData"]=files["data"][0].clone();
                item["counts"]=json!({"views":rows(&files["views"]).len(),"data":rows(&files["data"]).len()});
            }
            Err((_code,Json(e)))=>item["outputsError"]=e["error"].clone()
        }
    }
    item
}

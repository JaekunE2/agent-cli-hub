use crate::rank;
use serde_json::{json,Value as V};
use std::{fs,path::Path};
#[path="bin/research-hook/gate/results.rs"] mod results;

fn read(file:&Path)->Option<V>{
    serde_json::from_str(fs::read_to_string(file).ok()?.trim_start_matches('\u{feff}')).ok()
}
fn strv<'a>(v:&'a V,d:&'a str)->&'a str{
    v.as_str().filter(|s|!s.is_empty()).unwrap_or(d)
}

#[napi_derive::napi]
pub fn review_applies(goal:String)->bool{
    matches!(goal.as_str(),""|"P9_review"|"P10_submission")
}
#[napi_derive::napi]
pub fn review_summary(project:String,harness:String)->String{
    let config=read(&Path::new(&harness).join("config.json")).unwrap_or_default();
    let c=&config["review"];
    let (rounds,rec,bench,reasons,stalled)=results::check(&Path::new(&project).join("research"),c);
    json!({
        "cfg":{
            "max_review_rounds":c["max_review_rounds"].as_u64().unwrap_or(10),
            "min_recommendation":strv(&c["min_recommendation"],"weak accept"),
            "benchmark_max_rank":c["benchmark_max_rank"].as_u64().unwrap_or(3)
        },
        "rounds":rounds,"recommendation":rec,"bench":bench,"passed":reasons.is_empty(),
        "reasons":reasons,"stalled":stalled
    }).to_string()
}

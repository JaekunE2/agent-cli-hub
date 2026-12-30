use crate::research_state::{object,replace};
use std::{env,fs,io::{self,Write},path::{Path,PathBuf}};
use serde_json::{json,Value as V};
use chrono::Utc;
use napi_derive::napi;
mod create;
mod template;
mod scaffold;
mod lineage;
mod registry;

const PHASES:[&str;10]=["P1_ideation","P2_venue","P3_literature","P4_plan","P5_experiment",
    "P6_analysis","P7_iterate","P8_writing","P9_review","P10_submission"];
fn val(v:&V)->&str{v.as_str().unwrap_or("")}
fn err(message:&str)->io::Error{io::Error::other(message)}
fn request(h:&Path,op:&str,v:V)->io::Result<V>{
    let dir=Path::new(val(&v["dir"]));
    let file=dir.join("research/state.json");
    match op{
        "metadata"=>Ok(json!({"PHASES":PHASES,"RESULTS":["positive","negative","mixed"],"HARNESS":h})),
        "config"=>registry::config(h),
        "list"=>Ok(V::Array(registry::list(&registry::config(h)?)?)),
        "read"=>object(&file),
        "update"=>Ok(json!(replace(&file,&v["before"],&v["after"])?)),
        "inbox"=>{
            let from=val(&v["from"]).replace(['\n','\r']," ");
            let stamp=val(&v["stamp"]);
            let text=val(&v["text"]).trim();
            let message=format!("\n## {stamp} · {from} (unread)\n{text}\n");
            fs::OpenOptions::new().create(true).append(true).open(dir.join("research/INBOX.md"))?
                .write_all(message.as_bytes())?;
            Ok(V::Null)
        }
        "vars"=>template::vars(h,&registry::config(h)?,val(&v["node"])),
        "render"=>Ok(json!(template::render(val(&v["text"]),&v["vars"]))),
        "slug"=>Ok(json!(registry::slug(val(&v)))),
        "create"=>create::run(h,&v),
        _=>Err(err("unknown research operation"))
    }
}

#[napi]
pub fn research_project(harness:String,operation:String,raw:String)->napi::Result<String>{
    let input=serde_json::from_str(&raw).map_err(|e|napi::Error::from_reason(e.to_string()))?;
    request(Path::new(&harness),&operation,input).map(|v|v.to_string())
        .map_err(|e|napi::Error::from_reason(e.to_string()))
}

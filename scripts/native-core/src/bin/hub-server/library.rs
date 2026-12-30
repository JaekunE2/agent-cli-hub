use axum::{extract::State,http::{HeaderMap,StatusCode},Json};
use serde_json::{json,Value};
use std::{fs,path::{Path,PathBuf}};
use crate::{redaction::clean,schedule::storage::digest};
pub(crate) mod files;
pub(crate) mod config;
pub(crate) mod scan;
mod index;
pub(crate) mod links;
pub(crate) mod save;
mod history;
mod external;
mod sources;
mod compile;
pub(crate) mod jobs;
pub(crate) static GATE:tokio::sync::Mutex<()>=tokio::sync::Mutex::const_new(());
type Output=Result<Value,String>;
const BAD:&str="위키 저장소 경로와 파일을 확인하세요.";
const REFRESH:&str="공용 보관함이 변경되었습니다. 새로고침하세요.";
fn text(v:&Value)->&str{v.as_str().unwrap_or_default()}

mod original;
mod import;
mod handler;
pub(crate) mod remote;
pub(crate) use remote::remote;
pub(crate) use handler::handle;
pub(crate) mod sidechat;

fn run(b:&Value,local:bool,token:&str)->Output{
    let cfg=config::load()?;
    let action=text(&b["action"]);
    if action!="list"&&b["binding"]!=cfg.binding{return Err(REFRESH.into())}
    match action{
        "bind"|"inspect"|"vaults"|"recall"|"auto-learning" if !local=>Err("허브 PC에서 설정하세요.".into()),
        "bind"|"inspect"|"recall"|"auto-learning"=>cfg.set(b,token),
        "vaults"=>config::vaults(),
        "list"=>jobs::list(&cfg,b,local,token),
        "jobs"=>jobs::run(&cfg,b,token),
        "chunk" if !cfg.external=>original::chunk(b),
        "compile"=>compile::run(&cfg,b,token),
        "save"|"activity"|"history" if cfg.external=>Err("기존 LLM 위키는 읽기 전용입니다.".into()),
        "activity" if files::directory(&cfg.root)?=>index::activity(&cfg.root,b),
        "save"|"history"=>save::run(&cfg,b,token),
        _=>Err("지원하지 않는 작업입니다.".into())
    }
}

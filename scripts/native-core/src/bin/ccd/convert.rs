use super::{Args,PathBuf,text,json,V,env,print,list as rows};
use std::{path::Path,fs,io::{Write,Read}};
use axum::http::StatusCode;
type Result<T>=std::result::Result<T,StatusCode>;
const IO:StatusCode=StatusCode::SERVICE_UNAVAILABLE;
const BAD:StatusCode=StatusCode::BAD_REQUEST;
const FAIL:StatusCode=StatusCode::UNPROCESSABLE_ENTITY;
#[path="../hub-server/dashboard/home/support/converter/engine.rs"]
mod engine;
#[path="../hub-server/dashboard/home/support/converter/files.rs"]
mod files;
mod paths;
use paths::*;
mod catalog;
mod cli;
mod office;
use crate::browser;
#[path="../convert/jelly/mod.rs"]
mod jelly;
mod jelly_run;
pub(super) async fn run(a:&Args)->super::Result<()>{
    if a.pos(1)=="jelly"{
        return match jelly_run::run(a).await{
            Ok(v)=>{print(&v);Ok(())}
            Err(e)=>{print(&json!({"error":e}));Err(e.into())}
        }
    }
    let result=match a.pos(1){
        "catalog"=>catalog::find(a),
        "filee"|"targets"=>cli::filee(a),
        _=>office::run(a)
    };
    match result{
        Ok(v)=>{print(&v);Ok(())}
        Err(e)=>{
            let msg=match e{
                StatusCode::CONFLICT=>"출력 경로에 파일이 있습니다. 다른 이름으로 저장하세요.",
                StatusCode::PAYLOAD_TOO_LARGE=>"파일이 너무 큽니다.",
                BAD=>"입력, 출력 확장자와 옵션을 확인하세요.",
                IO=>"파일을 열거나 쓸 수 없습니다.",
                _=>"형식, 파일과 로컬 변환 엔진을 확인하세요."
            };
            print(&json!({"error":msg}));
            Err(msg.into())
        }
    }
}

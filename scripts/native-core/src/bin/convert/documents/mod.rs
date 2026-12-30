use std::{path::Path,io::Write};
use axum::http::StatusCode;
use serde_json::{json,Value as V};
type Result<T>=std::result::Result<T,StatusCode>;
const BAD:StatusCode=StatusCode::BAD_REQUEST;
const IO:StatusCode=StatusCode::SERVICE_UNAVAILABLE;
const FAIL:StatusCode=StatusCode::UNPROCESSABLE_ENTITY;
#[path="../../ccd/convert/office/archive.rs"]
mod archive;
#[path="../../ccd/convert/office/data.rs"]
mod data;
#[path="../../ccd/convert/office/pdf.rs"]
mod pdf;
type Tool=(&'static str,&'static str,&'static str,&'static str,usize);
const TOOLS:[Tool;13]=[
 ("pdf-merge","PDF 합치기","pdf","pdf",40),
 ("pdf-extract","쪽 추출","pdf","pdf",1),
 ("pdf-rotate","오른쪽 90° 회전","pdf","pdf",1),
 ("images-pdf","이미지를 PDF로 묶기","png jpg jpeg","pdf",40),
 ("csv-json","CSV → JSON","csv","json",1),
 ("csv-md","마크다운 표 만들기","csv","md",1),
 ("csv-merge","CSV 행 합치기","csv","csv",40),
 ("json-csv","JSON → CSV","json","csv",1),
 ("json-format","JSON 들여쓰기","json","json",1),
 ("json-min","JSON 압축","json","json",1),
 ("unique","중복 줄 제거","txt md log","txt",1),
 ("join","텍스트 합치기","txt md log","txt",40),
 ("zip","ZIP으로 묶기","*","zip",40)
];
fn matching(files:&[String])->impl Iterator<Item=&'static Tool>+'_{
    TOOLS.iter().filter(|(_,_,input,_,max)|files.len()<=*max&&
        files.iter().all(|f|*input=="*"||Path::new(f).extension().is_some_and(|s|
            input.split(' ').any(|i|s.eq_ignore_ascii_case(i)))))
}
pub fn list(files:&[String])->Vec<V>{
    matching(files).map(|(id,label,input,ext,max)|json!({
        "id":id,"label":label,"input":input,"ext":ext,"max":max})).collect()
}
pub fn run(id:&str,files:&[String],src:Vec<Vec<u8>>,pages:&str)->Result<(&'static str,Vec<u8>)>{
    let &(_,_,_,ext,_)=matching(files).find(|t|t.0==id).ok_or(BAD)?;
    if files.is_empty()||files.len()!=src.len()||(id=="pdf-extract")==pages.is_empty()||pages.len()>4096{return Err(BAD)}
    let limit=if matches!(ext,"pdf"|"zip"){32<<20}else{8<<20};
    if src.iter().map(Vec::len).sum::<usize>()>limit{return Err(StatusCode::PAYLOAD_TOO_LARGE)}
    let out=match ext{
        "zip"=>archive::zip(files,src)?,
        "pdf"=>pdf::run(id,src,pages)?,
        _=>data::run(id,src)?
    };
    Ok((ext,out))
}

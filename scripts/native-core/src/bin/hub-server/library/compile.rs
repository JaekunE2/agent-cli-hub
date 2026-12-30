use super::*;
use std::collections::HashSet;
use base64::{Engine,engine::general_purpose::STANDARD};
use config::Config;
mod journal;
pub(super) use journal::recover;
mod section;
const INVALID:&str="지식 문서의 경로, 본문 또는 버전을 확인하세요.";
const END:&str="<!-- hub-wiki:end -->";
struct Change{id:String,body:String,old:Option<Vec<u8>>}
pub(super) fn run(c:&Config,b:&Value,token:&str)->Output{
    if c.external||!files::directory(&c.root)?{return Err(REFRESH.into())}
    let mut scan=scan::collect(&c.root,token)?;
    sources::inspect(&mut scan.pages);
    let raw=scan.pages.iter().find(|p|p["id"]==b["raw"]&&p["sourceHash"].is_string()&&
        p["sourceHash"]==b["sourceHash"]).ok_or("학습 도중 원문이 변경됐습니다.")?;
    let items=b["items"].as_array().filter(|a|(1..=6).contains(&a.len())).ok_or(INVALID)?;
    let mut seen=HashSet::new();
    let mut changes=vec![];
    let mut count=scan.pages.len();
    let mut size=scan.bytes;
    for item in items{
        let change=section::prepare(c,&scan,item,raw,token)?;
        if !seen.insert(change.id.to_lowercase()){return Err("같은 문서를 중복 선택했습니다.".into())}
        if change.old.as_deref()==Some(change.body.as_bytes()){continue}
        if let Some(old)=&change.old{size=size.saturating_sub(old.len())}
        else{count+=1}
        size+=change.body.len();
        if count>2000||size>scan::LIMIT{return Err("보관함 크기를 확인하세요.".into())}
        changes.push(change)
    }
    let mut result=json!({"ok":true,"count":changes.len()});
    if changes.is_empty(){return Ok(result)}
    journal::commit(c,&changes)?;
    for row in changes{
        if index::record(&c.root,&row.id,row.old.is_none(),&row.body).is_err(){
            result["warning"]=json!("문서를 저장했지만 색인 또는 변경 기록을 갱신하지 못했습니다.")
        }
    }
    Ok(result)
}

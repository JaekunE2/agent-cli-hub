use super::*;
use crate::Hub;
use config::Config;
mod queue;
mod request;
mod worker;
mod model;
mod merge;
mod project;
pub(crate) use project::collect;
pub(crate) use worker::wake;
pub(super) use request::run;
use queue::Queue;
const INPUT:&str="사용할 AI와 원문 목록을 확인하세요.";
const STALE:&str="위키 원문이 변경되었거나 이동되었습니다.";
fn valid(agent:&Value)->bool{matches!(agent.as_str(),Some("codex"|"claude"|"agy"))}
fn active(r:&Value)->bool{matches!(r["state"].as_str(),Some("queued"|"running"))}
pub(super) fn list(c:&Config,b:&Value,local:bool,token:&str)->Output{
    let mut result=scan::list(c,b,local,token)?;
    if !c.external{
        result["compile"]=json!(true);
        result["wikiImport"]=json!(true);
        result["originals"]=json!(true);
        result["jobs"]=Queue::load(c)?.view(c);
    }
    Ok(result)
}

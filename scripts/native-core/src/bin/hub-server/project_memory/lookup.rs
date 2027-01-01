use super::*;
use std::{collections::{HashMap,HashSet},time::{Instant,Duration}};
mod scope;
mod daily;
pub(super) use daily::day;
mod records;
mod sources;
mod artifacts;
mod transcripts;
pub(super) use transcripts::transcript_link;
mod rank;
mod result;
pub(super) use scope::Scope;

pub(super) async fn run(b:V,h:Hub)->Output{
    static LIMIT:tokio::sync::Semaphore=tokio::sync::Semaphore::const_new(3);
    let permit=LIMIT.try_acquire().map_err(|_|"검색 중입니다. 잠시 후 다시 시도하세요.")?;
    let task=tokio::task::spawn_blocking(move||{
        let _permit=permit;
        let start=Instant::now();
        let s=Store::load(&b)?;
        if !auto::available(&s)||s.root.is_none(){return Err(INVALID.into())}
        let q=text(&b["query"]).trim();
        if !(2..=512).contains(&q.chars().count()){return Err("검색어를 2~512자로 입력하세요.".into())}
        let words=query::terms(q);
        if words.is_empty(){return Err("두 글자 이상의 구체적인 검색어를 입력하세요.".into())}
        let scope=Scope::new(&s,&b)?;
        let mut search=Search{scope:&scope,token:&h.auth.token,start,end:start+Duration::from_millis(850),
            rows:vec![],partial:false,shared:false,sessions:vec![],q,retry:query::fallback(&words),words};
        search.notes()?;
        search.wiki()?;
        search.meetings()?;
        search.history();
        search.artifacts();
        search.with_transcripts(&b)
    });
    tokio::time::timeout(Duration::from_millis(1100),task).await
        .map_err(|_|"검색 시간이 초과되었습니다. 범위를 좁혀 주세요.")?.map_err(|_|BAD)?
}
struct Search<'a>{
    scope:&'a Scope<'a>,token:&'a str,start:Instant,end:Instant,q:&'a str,words:Vec<String>,retry:Vec<String>,
    rows:Vec<V>,sessions:Vec<String>,partial:bool,shared:bool
}
impl Search<'_>{
    fn full(&mut self)->bool{
        let stop=Instant::now()>=self.end||self.rows.len()>=3000;
        self.partial|=stop;
        stop
    }
}

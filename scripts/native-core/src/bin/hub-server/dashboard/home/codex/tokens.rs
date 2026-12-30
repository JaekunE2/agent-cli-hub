use super::*;
use std::collections::{BTreeMap as Map,BTreeSet as Set,HashMap};
use crate::sessions::disk::File;
const WEEK:i64=604800;
const MAX:u64=9_007_199_254_740_991;
mod ledger;
mod native;
mod capture;
pub(crate) use capture::{Cursor,Turn,watch};
mod windows;
mod aggregate;
mod estimate;
pub(crate) use estimate::request_cost;
fn stamp(s:&str)->Option<i64>{
    chrono::DateTime::parse_from_rfc3339(s).ok().map(|d|d.timestamp_millis())
}
fn valid(t:&str)->bool{
    !t.is_empty()&&t.len()<=254&&t.bytes().all(|c|c.is_ascii_alphanumeric()||b"._:+@-[]".contains(&c))&&
        crate::redaction::clean(t,"")==t
}
fn pct(v:&V)->Option<f64>{v.as_f64().filter(|n|(0.0..=100.0).contains(n))}
fn within(end:i64,at:i64)->bool{end>WEEK&&end<MAX as i64/1000&&((end-WEEK)*1000..end*1000).contains(&at)}
fn selected(needle:&str,owner:&str)->bool{
    needle.is_empty()||owner==needle||owner.split('@').next()==Some(needle)
}
#[derive(Clone)]
struct Event{
    at:i64,end:i64,plan:String,model:String,effort:String,tokens:[u64;5],used:Option<f64>
}
pub(super) fn report(b:&V,usage:&V)->Result<V>{
    let needle=text(&b["account"]).trim().to_ascii_lowercase();
    if !needle.is_empty()&&!valid(&needle){return Err(BAD)}
    let week=b.get("week").is_some();
    let now=crate::usage::millis();
    let ledger=ledger::read(week,now)?;
    let windows=windows::Windows::new(&ledger.windows,usage,&needle,now);
    let mut stats=aggregate::Stats::default();
    for e in ledger.events.values(){
        if week&&(!within(e.end,now)||e.at>now){continue}
        let owner=windows.resolve(e);
        if !selected(&needle,&owner){continue}
        if week{
            let end=windows.latest.get(&owner).copied().unwrap_or(e.end);
            if end.abs_diff(e.end)>1||!within(end,e.at){continue}
        }
        stats.push(owner,e,week)?;
    }
    let mut out=stats.finish(windows,week)?;
    out["collectedAt"]=ledger.collected;
    Ok(out)
}

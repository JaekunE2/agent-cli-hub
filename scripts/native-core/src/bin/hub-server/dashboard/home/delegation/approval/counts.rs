use super::*;
use std::{collections::HashMap,sync::LazyLock};
#[derive(Default)]
struct Usage{day:String,total:u64,sessions:HashMap<String,u64>}
static USAGE:LazyLock<Mutex<Usage>>=LazyLock::new(Mutex::default);
fn today()->String{crate::local_time::now().unwrap_or_else(||chrono::Utc::now().naive_utc()).date().to_string()}
pub(in crate::dashboard::home::delegation) fn stats(out:&mut V)->Result<()>{
    let usage=USAGE.lock().map_err(|_|IO)?;
    let day=today();
    out["dailyCount"]=json!(if usage.day==day{usage.total}else{0});
    out["dailyDate"]=json!(day);
    Ok(())
}
pub(super) fn check(cfg:&V,b:&V,record:bool)->Result<()>{
    let mut usage=USAGE.lock().map_err(|_|IO)?;
    let day=today();
    if usage.day!=day{*usage=Usage{day,..Usage::default()}}
    let sid=text(&b["sessionId"]);
    let key=if sid.is_empty(){format!("term:{}",binding::term_id(&b["termId"]))}else{sid.to_owned()};
    if usage.total>=cfg["maxCallsPerDay"].as_u64().ok_or(IO)? ||
        usage.sessions.get(&key).copied().unwrap_or(0)>=cfg["maxCallsPerSession"].as_u64().ok_or(IO)?{
        return Err(StatusCode::TOO_MANY_REQUESTS)
    }
    if record{
        usage.total+=1;
        *usage.sessions.entry(key).or_default()+=1;
    }
    Ok(())
}

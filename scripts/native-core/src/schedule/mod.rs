use serde_json::{Value as V,json};
type Result<T>=std::result::Result<T,&'static str>;
mod cron;
pub mod preview;
pub mod view;
pub mod input;
pub mod fields;
pub mod storage;
const HORIZON:i64=366*5*86400000;

pub fn slot(t:&V,from:i64,through:Option<i64>,distant:bool)->Result<Option<i64>>{
    if through.is_some_and(|v|v<from){return Ok(None)}
    if t["kind"]=="interval"{
        let step=t["everyMinutes"].as_i64().filter(|n|(1..=10080).contains(n))
            .ok_or("Interval must be between 1 and 10080 minutes")?*60000;
        let anchor=t["anchorAt"].as_str().and_then(|s|chrono::DateTime::parse_from_rfc3339(s).ok())
            .ok_or("Invalid interval anchor")?.timestamp_millis();
        let index=through.unwrap_or(from).checked_sub(anchor).ok_or("Invalid interval")?.div_euclid(step);
        let i=if through.is_some(){index}else{(index+1).max(1)};
        let value=step.checked_mul(i).and_then(|n|anchor.checked_add(n)).ok_or("Time out of range")?;
        return Ok((i>0&&value>=from).then_some(value))
    }
    let spec=cron::Cron::parse(t)?;
    if let Some(end)=through{return spec.find(from,end,true)}
    let end=from.checked_add(if distant{HORIZON*2}else{HORIZON}).ok_or("Time out of range")?;
    spec.find(from+1,end,false)?.map(Some).ok_or("Cron has no occurrence within five years")
}
pub fn iso(ms:i64)->Result<String>{
    Ok(chrono::DateTime::from_timestamp_millis(ms).ok_or("Time out of range")?
        .to_rfc3339_opts(chrono::SecondsFormat::Millis,true))
}

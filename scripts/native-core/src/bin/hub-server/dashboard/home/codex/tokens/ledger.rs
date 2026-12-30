use super::*;
mod cache;
pub(super) struct Data{pub events:HashMap<String,Event>,pub windows:V,pub collected:V}
pub(super) fn decode(row:&V)->Option<Event>{
    let ts=row["ts"].as_i64()?;
    if !(1..=MAX as i64).contains(&ts){return None}
    let nums=row["tokens"].as_array()?;
    if nums.len()!=5{return None}
    let mut tokens=[0;5];
    for (n,v) in tokens.iter_mut().zip(nums){*n=v.as_u64().filter(|x|*x<=MAX)?}
    if tokens[1]>tokens[0]||tokens[4]>tokens[3]{return None}
    let label=|k:&str|row[k].as_str().filter(|s|valid(s)).unwrap_or("").to_owned();
    Some(Event{at:ts,end:row["reset"].as_i64().filter(|n|within(*n,ts)).unwrap_or(0),
        plan:label("plan").to_lowercase(),model:label("model"),effort:label("effort"),tokens,used:pct(&row["weeklyUsed"])})
}
fn month(at:i64)->String{
    chrono::DateTime::from_timestamp_millis(at).map(|d|d.format("%Y-%m").to_string()).unwrap_or_default()
}
pub(super) fn read(week:bool,now:i64)->Result<Data>{
    let root=cache::read("data/codex-cli-tokens.json")?.unwrap_or_else(||std::sync::Arc::new(json!({})));
    if !root.is_object(){return Err(IO)}
    let mut events=HashMap::new();
    let mut merge=|v:&V|->Result<()>{
        let Some(data)=v.as_object()else{return Err(IO)};
        for (k,r) in data{
            if k.len()>1024||events.len()>250_000{return Err(IO)}
            if let Some(e)=decode(r){events.insert(k.clone(),e);}
        }
        Ok(())
    };
    if root["sharded"]==true{
        let start=month(now-WEEK*1000);
        let end=month(now);
        for k in rows(&root["shards"]).iter().map(text){
            if k!="legacy"{
                if k.len()!=7||!k.bytes().enumerate().all(|(i,c)|if i==4{c==b'-'}else{c.is_ascii_digit()}){continue}
                if week&&k!=start&&k!=end{continue}
            }
            if let Some(r)=cache::read(&format!("data/codex-cli-tokens-shards/{k}.json"))?{merge(&r)?}
        }
    }
    if let Some(v)=root.get("events"){merge(v)?}
    if !week{
        if let Some(first)=events.values().map(|event|event.at).min(){watch::recover(first)}
    }
    let mut data=Data{events,windows:root["windows"].clone(),collected:root["collectedAt"].clone()};
    native::append(&mut data,week,now)?;
    Ok(data)
}

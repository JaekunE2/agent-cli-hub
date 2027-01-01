use super::{Source,V,json};

mod live;
mod sample;
mod public;
pub(super) use sample::{event,latest};
pub(super) use live::active;
pub(crate) use public::for_relay;
pub(crate) use live::annotate;
#[cfg(test)] mod tests;

#[derive(Clone)]
pub(super) struct Hint{model:String,effort:Option<String>,at:Option<u64>}

impl Hint{
    pub(super) fn apply(&self,row:&mut V){
        row["model"]=json!(self.model);
        if row["effortObserved"]==true{return}
        if let Some(level)=&self.effort{row["effort"]=json!(level)}
        else if let Some(fields)=row.as_object_mut(){fields.remove("effort");}
    }
}

fn level(agent:&str,s:&str)->bool{
    matches!(agent,"codex"|"claude"|"agy"|"cursor")&&matches!(s,"minimal"|"low"|"medium"|"high"|"xhigh"|"max"|"ultra")
        ||agent=="codex"&&s=="persistent"
}
fn millis(ts:&V)->Option<u64>{
    if let Some(n)=ts.as_u64().or_else(||ts.as_str()?.parse::<u64>().ok()){
        return Some(if (1_000_000_000..10_000_000_000).contains(&n){n*1000}else{n})
    }
    let at=chrono::DateTime::parse_from_rfc3339(ts.as_str()?).ok()?;
    u64::try_from(at.timestamp_millis()).ok()
}

// A newer model is one observation, never a patch over an older turn's effort.
fn hint(agent:&str,row:&V,field:&str,ts:&V)->Option<Hint>{
    let config=(agent=="codex"&&field=="model").then(||&row["collaboration_mode"]["settings"]);
    let model=row.get(field).or_else(||config?.get("model"))?.as_str()?;
    if !public::allowed(agent,model){return None}
    let effort=row.get("effort").or_else(||row.get("reasoning_effort"))
        .or_else(||config.filter(|v|v["model"]==model)?.get("reasoning_effort"))
        .and_then(V::as_str).filter(|s|level(agent,s)).map(str::to_owned);
    let at=millis(ts);
    Some(Hint{model:model.to_owned(),effort,at})
}

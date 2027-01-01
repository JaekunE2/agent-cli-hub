use super::{Source,V,json};

mod live;
mod sample;
pub(super) use sample::latest;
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

fn valid(agent:&str,s:&str)->bool{
    let codex=s.starts_with("gpt-")||s.starts_with('o')&&s.as_bytes().get(1).is_some_and(u8::is_ascii_digit);
    let claude=s.starts_with("claude-")||matches!(s,"opus"|"sonnet"|"haiku"|"fable");
    let known=match agent{
        "codex"=>codex,"claude"=>claude,
        "agy"=>claude||s.starts_with("gemini-")||s.starts_with("gpt-oss-"),
        _=>false,
    };
    known&&s.len()<=80&&s.bytes().all(|c|c.is_ascii_alphanumeric()||b".-[]_".contains(&c))
        &&crate::redaction::clean(s,"")==s
}

// A newer model is one observation, never a patch over an older turn's effort.
fn hint(agent:&str,row:&V,field:&str,ts:&V)->Option<Hint>{
    let model=row[field].as_str()?;
    if !valid(agent,model){return None}
    let effort=row.get("effort").or_else(||row.get("reasoning_effort"))
        .and_then(V::as_str).filter(|s|matches!(*s,"minimal"|"low"|"medium"|"high"|"xhigh"|"max"|"ultra")
            ||agent=="codex"&&*s=="persistent").map(str::to_owned);
    let at=ts.as_u64().or_else(||chrono::DateTime::parse_from_rfc3339(ts.as_str()?).ok()
        .and_then(|v|u64::try_from(v.timestamp_millis()).ok()));
    Some(Hint{model:model.to_owned(),effort,at})
}

use super::*;
use regex::Regex;
use std::sync::LazyLock;
static MODEL:LazyLock<Regex>=LazyLock::new(||Regex::new(concat!(
    r"(?i)^(?:(set model to|model changed to|switched model to)\s+)?",
    r"(default|gpt-[a-z0-9.\-]{1,50}(?: (?:astra|sol|terra|luna))?|o[1-9][a-z0-9.\-]{0,40}|claude-[a-z0-9.\-]{1,50}|",
    r"(?:claude\s+)?(?:sonnet|opus|haiku|fable)(?:\s+[0-9.]+)?|gemini-[a-z0-9.\-]{1,50}|",
    r"gemini 4 (?:neon|carbon|argon|hydrogen)|gemini 3\.8 flash|gpt-oss 120b|",
    r"orchestrator(?: \((?:neon|carbon|argon)\))?)",
    r"(?:\s+\((claude-[a-z0-9.\-]{1,50}|recommended)\))?",
    r"(?:\s*[·|]?\s+(minimal|low|medium|high|xhigh|max|ultra|persistent)(?: effort)?)?",
    r"(?:\s+fast)?\s*(?:[·|]\s*(.*))?$"
)).unwrap());
static EFFORT:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"(?i)^(?:reasoning )?effort (?:set|changed) to (minimal|low|medium|high|xhigh|max|ultra|persistent)\.?$").unwrap());
pub(crate) fn settings(rows:&[String],agent:&str)->V{
    let mut out=json!({});
    let mut below_prompt=true;
    for line in rows.iter().rev().filter(|s|!s.trim().is_empty()).take(8){
        if line.trim_start().starts_with(['›','❯','>']){below_prompt=false;continue}
        if line.len()>512{continue}
        let (s,footer)=model::strip(line,agent);
        if out["effort"].is_null(){
            if let Some(c)=EFFORT.captures(s){out["effort"]=json!(c[1].to_ascii_lowercase())}
        }
        let Some(c)=MODEL.captures(s)else{continue};
        if !below_prompt&&!footer&&c.get(1).is_none(){continue}
        let alias=c.get(3).map(|m|m.as_str()).filter(|v|v.starts_with("claude-"));
        let raw=alias.unwrap_or(&c[2]).to_ascii_lowercase();
        let effort=c.get(4).map_or(String::new(),|v|v.as_str().to_ascii_lowercase());
        let tail=c.get(5).map_or("",|v|v.as_str());
        let marked=footer||c.get(1).is_some()||agent!="codex"&&!effort.is_empty()&&s.contains(['·','|']);
        if !model::status(agent,&raw,tail,marked){continue}
        let (model,effort)=model::normalize(raw,effort,agent);
        if model.len()>80{continue}
        out["model"]=json!(model);
        if !effort.is_empty()&&out["effort"].is_null(){out["effort"]=json!(effort)}
        for part in tail.split(['·','|']).map(str::trim){
            if matches!(part,"full access"|"read-only"|"workspace-write"|"plan mode"|"auto mode"){
                out["mode"]=json!(part.replace(' ',"-"));
            }
        }
        break
    }
    out
}

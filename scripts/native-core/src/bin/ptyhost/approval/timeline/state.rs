use super::*;
use regex::Regex;
use std::sync::LazyLock;
static MODEL:LazyLock<Regex>=LazyLock::new(||Regex::new(concat!(
    r"(?i)^(?:(set model to|model changed to|switched model to)\s+)?",
    r"(default|gpt-[a-z0-9.\-]{1,50}|o[1-9][a-z0-9.\-]{0,40}|claude-[a-z0-9.\-]{1,50}|",
    r"(?:claude\s+)?(?:sonnet|opus|haiku)(?:\s+[0-9.]+)?|gemini-[a-z0-9.\-]{1,50}|",
    r"gemini 4 (?:neon|carbon|argon|hydrogen)|gemini 3\.8 flash|gpt-oss 120b|",
    r"orchestrator(?: \((?:neon|carbon|argon)\))?)",
    r"(?:\s*[·|]?\s+(low|medium|high|xhigh|max|ultra)(?: effort)?)?\s*(?:([·|])|$)"
)).unwrap());
static EFFORT:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"(?i)^(?:reasoning )?effort (?:set|changed) to (low|medium|high|xhigh|max|ultra)\.?$").unwrap());
pub(in crate::approval) fn settings(rows:&[String],agent:&str)->V{
    let mut out=json!({});
    for line in rows.iter().rev().filter(|s|!s.trim().is_empty()).take(8){
        let s=line.trim_matches([' ','│','┃','✻','╰','●','⎿','╭']);
        if s.len()>300{continue}
        if out["effort"].is_null(){
            if let Some(c)=EFFORT.captures(s){out["effort"]=json!(c[1].to_ascii_lowercase())}
        }
        if out["model"].is_string(){continue}
        let Some(c)=MODEL.captures(s)else{continue};
        if c.get(1).is_none()&&c.get(4).is_none()&&agent!="agy"{continue}
        let effort=c.get(3).map_or(String::new(),|v|v.as_str().to_ascii_lowercase());
        let (model,effort)=super::model::normalize(c[2].to_ascii_lowercase(),effort,agent);
        if model.len()>80{continue}
        out["model"]=json!(model);
        if !effort.is_empty()&&out["effort"].is_null(){out["effort"]=json!(effort)}
        for part in s.split(['·','|']).map(str::trim){
            if matches!(part,"full access"|"read-only"|"workspace-write"|"plan mode"|"auto mode"){
                out["mode"]=json!(part.replace(' ',"-"));
            }
        }
    }
    out
}

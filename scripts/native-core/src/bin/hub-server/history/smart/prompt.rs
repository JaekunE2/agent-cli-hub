const PHASE:&str="Start each status with one actual phase: [Analysis], [Design], [Build], [Test], [Summary], [Follow-up] or [Task], then a space and the report. ";
const TOOL:&str="Emit intermediate progress only alongside a tool call, never alone. ";
const FINAL:&str="Give a separate normal final reply.";
const SAFE:&str="No repeats, private reasoning, secrets or extra calls.";
const SETUP:&str=" For this and later requests ONLY when tagged, use the current Hub SMART tag's 24 hex digits as ID. At milestones (~10% or stage change) emit a standalone line [[HUB_PROGRESS|ID|N|brief status in user's language]]. N=integer 0-100 for the whole request or ?. Keep progress across retries.";
fn base(id:&str,setup:bool)->String{
    if setup{return format!("{SETUP} {SAFE} 100 only after verified completion. ")}
    format!(" For THIS request only: at meaningful changes (~10% or new stage, not per tool), emit a standalone line [[HUB_PROGRESS|{id}|N|brief status in user's language]]. N = integer 0-100 for the ENTIRE request, or ? if unknown. Keep progress across retries; explain any re-estimate. {SAFE} Use 100 only after completion and verification. ")
}
pub(super) fn full(id:&str,setup:bool)->String{
    format!(" [Hub SMART {id}]{}{PHASE}{TOOL}{FINAL}",base(id,setup))
}
pub(super) fn agy(id:&str)->String{
    format!(" For THIS request only: copy [[HUB_PROGRESS|{id}|N|status]] only alongside a tool call (never alone without a tool call), or with 100 and your final reply.")
}
pub(in crate::history) fn valid(id:&str,text:&str)->bool{
    if text.is_empty(){return true}
    if !text.starts_with(" For "){return false}
    if text==agy(id)||text==format!(" For THIS request only: at milestones copy [[HUB_PROGRESS|{id}|N|status]] exactly, replacing only N and status. {FINAL}"){return true}
    let Some(body)=text.strip_suffix(FINAL)else{return false};
    let setup=text.starts_with(SETUP);
    let plain=body.strip_suffix(TOOL).unwrap_or(body);
    if plain.strip_suffix(PHASE).unwrap_or(plain)==base(id,setup){return true}
    legacy::matches(id,text)
}
mod legacy;


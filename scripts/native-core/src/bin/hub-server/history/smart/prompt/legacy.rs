// Transitional native format in earlier saved transcripts.
pub(super) fn matches(id:&str,text:&str)->bool{
    let setup=text.starts_with(" For this and later requests ONLY when tagged,");
    let prefix=if setup{" For this and later requests ONLY when tagged, use the current Hub SMART tag's 24 hex digits as ID."}
        else{" For THIS request only:"};
    let key=if setup{"ID"}else{id};
    text==format!("{prefix} at milestones emit a standalone line [[HUB_PROGRESS|{key}|N|brief status in user's language]]. N is 0-100 for the whole request or ?. Start with [Analysis], [Design], [Build], [Test], [Summary], [Follow-up] or [Task]. Report intermediate progress only alongside tool calls. No repeats, private reasoning, secrets or extra calls. 100 only after verified completion. Give a separate normal final reply.")
}


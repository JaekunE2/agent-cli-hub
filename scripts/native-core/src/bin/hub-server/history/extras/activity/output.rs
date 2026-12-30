use super::*;
use serde::Deserialize;

#[derive(Deserialize)]
struct Event<'a>{
    #[serde(rename="type")]
    kind:&'a str,
    timestamp:Option<&'a str>,
    #[serde(borrow)]
    payload:Output<'a>,
}
#[derive(Deserialize)]
struct Output<'a>{
    #[serde(rename="type")]
    kind:&'a str,
    call_id:&'a str,
    is_error:Option<bool>,
}
impl Activity{
    // Skip the output body, but close the matching call even when it was very large.
    pub(in crate::history) fn output(&mut self,line:&[u8]){
        if !self.tools.iter().rev().any(|r|r["status"]=="start"){return}
        let Ok(e)=serde_json::from_slice::<Event>(line)else{return};
        let id=e.payload.call_id;
        if e.kind!="response_item"||!matches!(e.payload.kind,"function_call_output"|"custom_tool_call_output")
            ||id.is_empty()||id.len()>200{return}
        if line.len()<=64000&&(!self.follow.is_empty()||self.tasks.iter().rev().any(|r|r["id"]==id)){
            if let Ok(row)=serde_json::from_slice(line){self.observe("codex",&row)}
            return
        }
        let ts=e.timestamp.and_then(|s|chrono::DateTime::parse_from_rfc3339(s).ok())
            .map_or(0,|v|v.timestamp_millis());
        self.finish(&json!({"call_id":id,"is_error":e.payload.is_error}),ts);
    }
}

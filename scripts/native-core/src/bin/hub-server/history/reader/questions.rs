use super::{Reader,V};
use serde_json::json;

impl Reader{
    // Only transcript pages receive display labels. Indexes, forks and exports keep the tool name.
    pub(in crate::history) fn chat_message(&mut self,pos:u64,token:Option<&str>)->Option<V>{
        let mut row=self.message(pos)?;
        if self.agent=="codex"&&matches!(row["text"].as_str(),
            Some("⚙ request_user_input_async"|"⚙ request_user_input")){
            if let Some(list)=token.and_then(|t|questions(&self.buf,t)){row["userQuestions"]=list}
        }
        Some(row)
    }
}

fn questions(raw:&[u8],token:&str)->Option<V>{
    if raw.len()>65536{return None}
    let event=serde_json::from_slice::<V>(raw).ok()?;
    let call=&event["payload"];
    if call["type"]!="function_call"||!matches!(call["name"].as_str(),Some("request_user_input_async"|"request_user_input")){return None}
    let args=serde_json::from_str::<V>(call["arguments"].as_str()?).ok()?;
    let label=|v:&V,max|->Option<String>{
        let s=v.as_str()?.trim();
        if s.is_empty()||s.len()>max||s.contains('\0'){return None}
        Some(crate::diagnostics::report::scrub(s,token).0)
    };
    let mut out=vec![];
    for query in args["questions"].as_array()?.iter().take(8){
        let title=label(query.get("title").unwrap_or(&query["question"]),4096)?;
        let mut options=vec![];
        for item in query["options"].as_array().into_iter().flatten().take(12){
            options.push(label(item.get("label").unwrap_or(item),1024)?);
        }
        out.push(json!({"title":title,"options":options}));
    }
    (!out.is_empty()).then_some(V::Array(out))
}

#[test]
fn only_ask_labels_are_exposed(){
    let read=|name|questions(json!({"payload":{"type":"function_call","name":name,"arguments":json!({
        "private":"hidden","questions":[{"title":"Question?", "options":["first",{"label":"second","description":"hidden"},"maskme"]}]
    }).to_string()}}).to_string().as_bytes(),"maskme");
    assert!(read("other").is_none());
    assert_eq!(read("request_user_input_async"),Some(json!([{"title":"Question?","options":["first","second","[REDACTED_HUB_TOKEN]"]}])));
}

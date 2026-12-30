use super::*;

// A tool-only row must stay distinguishable from the final answer. Tool arguments may contain secrets.
pub(super) fn label(call:&V)->String{
    let raw=call["name"].as_str().filter(|x|!x.is_empty()).unwrap_or_else(||text(&call["type"]));
    let name=raw.chars().take(80).take_while(|c|c.is_alphanumeric()||"_.:-/".contains(*c)).collect::<String>();
    format!("⚙ {}",if name.is_empty(){"tool"}else{&name})
}
pub(super) fn assistant(data:&V,limit:usize)->Option<String>{
    let labels=data.as_array()?.iter().filter(|c|c["type"]=="tool_use")
        .take(32).map(label).collect::<Vec<_>>();
    (!labels.is_empty()).then(||labels.join("\n").chars().take(limit).collect())
}

#[test]
fn tool_rows_exclude_arguments_and_never_replace_answers(){
    let mut row=json!({"type":"assistant","message":{"content":[{"type":"tool_use",
        "name":"Bash","input":{"command":"sensitive"}},{"type":"tool_use","name":"Read\nextra"}]}});
    let parse=|v:&V|event("claude",v,&mut Info::default(),false,24000);
    assert_eq!(parse(&row).unwrap()["text"],"⚙ Bash\n⚙ Read");
    row["message"]["content"].as_array_mut().unwrap().push(json!({"type":"text","text":"완료"}));
    assert_eq!(parse(&row).unwrap()["text"],"완료");
    row["isSidechain"]=true.into();
    assert!(parse(&row).is_none());
}


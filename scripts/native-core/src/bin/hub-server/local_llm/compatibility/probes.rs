use super::*;

pub const CASES: [(&str,&str); 6] = [
    ("read_file","Read sample.txt."),
    ("search","Search file contents for the word amber."),
    ("write_file","Create sample.txt containing only amber."),
    ("apply_patch","Patch the only line of sample.txt from amber to blue using a Begin Patch block with Update File and @@."),
    ("run_command","Request the command node with one argument --version."),
    ("verify",""),
];

pub fn expected(name: &str) -> V {
    match name {
        "read_file" => json!({"path":"sample.txt"}),
        "search" => json!({"query":"amber"}),
        "write_file" => json!({"path":"sample.txt","content":"amber"}),
        "apply_patch" => json!({"patch":"*** Begin Patch\n*** Update File: sample.txt\n@@\n-amber\n+blue\n*** End Patch"}),
        "run_command" => json!({"command":"node","args":["--version"]}),
        _ => V::Null,
    }
}

pub fn parameters(name: &str) -> Option<V> {
    let args = expected(name);
    let fields = args.as_object()?;
    let mut properties = json!({});
    for k in fields.keys() {
        properties[k.as_str()] = if k == "args" {
            json!({"type":"array","items":{"type":"string"}})
        } else { json!({"type":"string"}) };
    }
    Some(json!({"type":"object","required":fields.keys().collect::<Vec<_>>(),"properties":properties}))
}

pub fn tools() -> Vec<V> {
    CASES.iter().filter_map(|&(name,_)| {
        let schema = parameters(name)?;
        Some(json!({"type":"function","function":{"name":name,"parameters":schema}}))
    }).collect()
}

// Only synthetic instructions and fixed results are sent. Never invoke a returned tool.
pub fn messages(task: &str) -> V {
    if !task.is_empty() {
        return json!([{"role":"user","content":format!("Use exactly one simulated tool call. {task}")}])
    }
    json!([
        {"role":"user","content":"Recheck sample.txt after the simulated edit. Reply only with the exact word read."},
        {"role":"assistant","content":"","tool_calls":[{"id":"call_demo","type":"function",
            "function":{"name":"read_file","arguments":expected("read_file").to_string()}}]},
        {"role":"tool","tool_call_id":"call_demo","content":"blue"}
    ])
}

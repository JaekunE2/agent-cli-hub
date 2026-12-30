use super::*;

#[test]
fn aliases_and_limits() {
    let schema = json!({"properties":{"path":{"type":"string"},"start_line":{"type":"integer"},
        "max_lines":{"type":"integer"},"head":{"type":"integer"}}});
    for name in ["read_file","open_file"] {
        let run = |args| prepare(name,args,&schema);
        assert_eq!(run(json!({"file_path":"a","line_start":"2","line_end":"3"})).unwrap(),
            json!({"path":"a","start_line":2,"max_lines":2}));
        assert_eq!(run(json!({"line":4})).unwrap(),json!({"start_line":4,"max_lines":1}));
        assert_eq!(run(json!({"head":3,"start_line":1,"max_lines":"3"})).unwrap(),json!({"head":3}));
        for v in [json!({"line_end":0}),json!({"end_line":1001}),json!({"start_line":3,"line":2}),
            json!({"line_end":3,"max_lines":1}),json!({"line_end":3,"end_line":4})] {
            assert_eq!(run(v),Err(INVALID));
        }
    }
    let schema = json!({"properties":{"paths":{"type":"array","items":{"type":"string"}},
        "max_lines":{"type":"integer","minimum":1,"maximum":160}},"required":["paths"]});
    assert_eq!(prepare("read_files",json!({"files":["a"],"max_lines":"200"}),&schema).unwrap(),
        json!({"paths":["a"],"max_lines":160}));
    assert!(prepare("read_files",json!({"files":[0]}),&schema).is_err());
}

#[test]
fn commands_are_data() {
    let schema = json!({"properties":{"script":{"type":"string"},"command":{"type":"string"},
        "args":{"type":"array","items":{"type":"string"}}},"oneOf":[
            {"required":["command"],"not":{"required":["script"]}},
            {"required":["script"],"not":{"required":["command"]}}]});
    for name in ["exec","run_command"] {
        let run = |args| prepare(name,args,&schema);
        assert_eq!(run(json!({"cmd":"echo","command":null})).unwrap(),json!({"script":"echo"}));
        assert_eq!(run(json!({"executable":"node","arguments":["-v"],"script":null})).unwrap(),
            json!({"command":"node","args":["-v"]}));
        for v in [json!({"cmd":"a","command":"b"}),json!({"cmd":"a","script":"b"}),json!({"args":[1]})] {
            assert_eq!(run(v),Err(INVALID));
        }
    }
    let mcp = json!({"a":{"nested":[null]}});
    assert_eq!(prepare("mcp_demo",mcp.clone(),&schema).unwrap(),mcp);
    assert_eq!(prepare("mcp_demo",json!([]),&schema),Err(INVALID));
}

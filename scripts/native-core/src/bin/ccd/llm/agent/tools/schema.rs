use super::*;

pub(in crate::llm::agent) fn definitions(a:&Args)->V{
    let key=json!({"type":"integer","minimum":1,"maximum":8,"description":"1-based workspace, default 1"});
    let path=json!({"type":"string","description":"Relative workspace path"});
    let string=json!({"type":"string"});
    let lines=json!({"type":"integer","minimum":1,"maximum":200});
    let max=json!({"type":"integer","minimum":1,"maximum":100});
    let p=|name:&str,mut fields:V,required:V|{
        fields["workspace"]=key.clone();
        json!({"type":"function","function":{"name":name,"parameters":{
            "type":"object","properties":fields,"required":required,"additionalProperties":false
        }}})
    };
    let mut specs=vec![
        p("list_dir",json!({"path":path,"recursive":{"type":"boolean"},
            "depth":{"type":"integer","minimum":1,"maximum":8}}),json!([])),
        p("read_file",json!({"path":path,"start_line":{"type":"integer","minimum":1},
            "max_lines":lines,"head":lines,"tail":lines}),json!(["path"])),
        p("read_files",json!({"paths":{"type":"array","items":path,"minItems":1,"maxItems":5},
            "max_lines":lines}),json!(["paths"])),
        p("find",json!({"query":string,"directory":path,"max_results":max}),json!(["query"])),
        p("glob",json!({"pattern":string,"directory":path,"max_results":max}),json!(["pattern"])),
        p("search",json!({"query":string,"directory":path,"glob":string,"max_results":max}),json!(["query"])),
        p("file_info",json!({"path":path}),json!(["path"]))
    ];
    if a.get("review")=="propose"{
        for mut spec in [
            p("write_file",json!({"path":path,"content":string,"append":{"type":"boolean"}}),
                json!(["path","content"])),
            p("edit_file",json!({"path":path,"old_text":string,"new_text":string,
                "replace_all":{"type":"boolean"}}),json!(["path","old_text","new_text"])),
        ]{
            spec["function"]["description"]=json!("Preview only. No file is written. Never claim this was saved.");
            specs.push(spec);
        }
    }
    if a.get("agent-tools")=="metadata"{
        let mut spec=p("read_tool",json!({"name":string}),json!([]));
        spec["function"]["parameters"]["properties"]=json!({"name":string});
        spec["function"]["description"]=json!("Inspect names, languages and approval status only.");
        specs.push(spec);
    }
    V::Array(specs)
}

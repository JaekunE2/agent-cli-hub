use super::*;
const NAMES: &[&str] = &["list_dir","open_folder","print_tree","read_file","open_file","close_file","read_files","file_info","find","glob","search","hub_status","hub_search","hub_log"];

pub fn parameters(name: &str) -> Option<V> {
    let string = json!({"type":"string"});
    let positive = json!({"type":"integer","minimum":1});
    let (mut properties,required) = match name {
        "read_file"|"open_file" => (json!({"path":string,"start_line":positive,
            "max_lines":{"type":"integer","minimum":1,"maximum":1000},
            "head":{"type":"integer","minimum":1,"maximum":1000},
            "tail":{"type":"integer","minimum":1,"maximum":1000}}),json!(["path"])),
        "list_dir"|"open_folder"|"print_tree" => (json!({"path":string,
            "recursive":{"type":"boolean"},"depth":{"type":"integer","minimum":0,"maximum":6}}),json!([])),
        "close_file"=>(json!({}),json!([])),
        "file_info" => (json!({"path":string}),json!(["path"])),
        "read_files" => (json!({"paths":{"type":"array","items":string,"minItems":1,"maxItems":5},
            "max_lines":{"type":"integer","minimum":1,"maximum":160}}),json!(["paths"])),
        "find" => (json!({"query":string}),json!(["query"])),
        "glob" => (json!({"pattern":string}),json!(["pattern"])),
        "search" => (json!({"query":string,"directory":string,"glob":string,"max_results":positive}),json!(["query"])),
        "read_vault_skill" => (json!({"name":string,"file":string}),json!(["name"])),
        "hub_status" => (json!({}),json!([])),
        "hub_search" => (json!({"query":string}),json!(["query"])),
        "hub_log" => (json!({"id":string,"at":{"type":"integer","minimum":0},"count":positive}),json!(["id"])),
        _ => return None,
    };
    if !name.starts_with("hub_") && name!="read_vault_skill"{properties["cwd"]=string;}
    Some(json!({"type":"object","properties":properties,"required":required,"additionalProperties":false}))
}

pub fn permitted(name:&str)->bool {matches!(name,"read_files"|"file_info"|"find"|"glob"|"search")}
pub fn schemas(files_only:bool) -> Vec<V> {
    NAMES.iter().filter(|name|!files_only || permitted(name)).map(|name|json!({"type":"function","function":{
        "name":name,"parameters":parameters(name)}})).collect()
}

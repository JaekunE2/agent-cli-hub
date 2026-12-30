use super::*;
pub(super) fn update(id:&str,s:&str,name:&str,bin:&Path,home:&Path)->Result<String>{
    let cmd=json!({"command":bin,"args":[],"env":{"CODEX_HOME":home}});
    let toml=id=="codex";
    let mut cfg=if s.is_empty(){json!({})}else if toml{toml::from_str::<V>(s).map_err(|_|IO)?}
        else{serde_json::from_str::<V>(s).map_err(|_|IO)?};
    if !cfg.is_object(){return Err(IO)}
    let key=if toml{"mcp_servers"}else{"mcpServers"};
    if cfg.get(key).is_none(){cfg[key]=json!({})}
    if !cfg[key].is_object(){return Err(IO)}
    if let Some(prior)=cfg[key].get(name){
        if prior["command"]==cmd["command"]&&prior["args"]==cmd["args"]&&prior["env"]==cmd["env"]{
            return Ok(s.into())
        }
        return Err((Code::CONFLICT,"이미 사용 중인 MCP 이름입니다. 다른 이름을 선택하세요."))
    }
    cfg[key][name]=cmd;
    if !toml{return serde_json::to_string_pretty(&cfg).map_err(|_|IO)}
    cfg[key][name]["startup_timeout_sec"]=20.into();
    cfg[key][name]["tool_timeout_sec"]=60.into();
    let v=&cfg[key][name];
    let result=format!("{s}\n[mcp_servers.{name}]\ncommand = {}\nargs = []\nenv = {{ CODEX_HOME = {} }}\nstartup_timeout_sec = 20\ntool_timeout_sec = 60\n",v["command"],v["env"]["CODEX_HOME"]);
    if toml::from_str::<V>(&result).map_err(|_|IO)?!=cfg{return Err(IO)}
    Ok(result)
}
#[test]
fn preserve_foreign_servers(){
    let (bin,home)=(Path::new("fixture.exe"),Path::new("mock"));
    for (id,s) in [("claude",r#"{"mcpServers":{"foreign":{"command":"mock"}}}"#),
        ("codex","[mcp_servers.foreign]\ncommand=\"mock\"\n")]{
        let change=|s:&str,n:&str|update(id,s,n,bin,home);
        assert!(change(s,"foreign").is_err());
        let text=change(s,"chatgpt-dot").unwrap();
        assert!(text.contains("foreign"));
        assert_eq!(change(&text,"chatgpt-dot").unwrap(),text);
        assert!(change("[","chatgpt-dot").is_err())
    }
}

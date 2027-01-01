use super::*;

pub(super) fn scope(b:&V)->Result<(String,String)>{
    let (_,doc)=disk::visible(text(&b["id"]))?;
    if b["settingsRevision"].as_u64()!=Some(num(&doc["settingsRevision"])){return Err(CONFLICT)}
    if doc["allowReadTools"]==false||doc["projectReadOnly"]==true{return Err(DENIED)}
    let servers=registry::servers()?;
    let server=servers.iter().find(|s|s["id"]==doc["serverId"]).ok_or(DENIED)?;
    let scope=config::edit_scope(&doc,server).ok_or(DENIED)?;
    Ok((config::folder(&doc["cwd"])?,scope))
}

pub(super) fn run(root:&str,tool:&str,args:&V)->Result<V>{
    match tool{
        "project_info" if fields(args,&[])=>Ok(json!({"root":".","readOnly":true,
            "tools":["project_info","workspace_snapshot","batch_read","code_search"]})),
        "workspace_snapshot" if fields(args,&[])=>
            workspace::run(&[root.to_owned()],"list_dir",&json!({"path":"."})),
        "code_search" if fields(args,&["query"])&&args["query"].is_string()=>
            workspace::run(&[root.to_owned()],"search",&json!({"query":args["query"],"max_results":12})),
        "batch_read" if fields(args,&["paths"])=>{
            let paths=rows(&args["paths"]).iter().map(|s|text(s).to_owned()).collect::<Vec<_>>();
            if paths.is_empty()||paths.len()>4{return Err(INVALID)}
            for path in &paths{workspace::path::resolve(&[root.to_owned()],path)?;}
            read_only(root,&paths)
        }
        _=>Err(DENIED),
    }
}

use super::*;

// Per-launch settings leave the user's Claude configuration intact.
fn settings(env:&V)->Option<String>{
    let setup=install::snippet().ok()?;
    let cmd=text(&setup["command"]);
    if let Some(root)=env["CLAUDE_CONFIG_DIR"].as_str().map(std::path::PathBuf::from)
        .or_else(||env["USERPROFILE"].as_str().map(|s|Path::new(s).join(".claude"))){
        if let Some(bytes)=files::read(&root.join("settings.json"),2*1024*1024).ok().flatten(){
            if let Ok(v)=serde_json::from_slice::<V>(&bytes){
                if ["PreToolUse","PostToolUse","PostToolUseFailure"].iter().all(|name|
                    v["hooks"][*name].as_array().is_some_and(|groups|groups.iter().any(|g|
                        matches!(g["matcher"].as_str(),None|Some("*"|"^(Agent|Task)$"))&&g["hooks"].as_array()
                            .is_some_and(|items|items.iter().any(|i|i["type"]=="command"&&i["command"]==cmd))))){
                    return None
                }
            }
        }
    }
    let mut conf=setup["claudeSettings"].clone();
    for groups in conf["hooks"].as_object_mut()?.values_mut(){groups[0]["matcher"]="^(Agent|Task)$".into()}
    let data=serde_json::to_vec(&conf).ok()?;
    let dir=std::env::current_dir().ok()?.join("data");
    files::ensure(&dir).ok()?;
    let hash=crate::schedule::storage::digest(&data);
    let file=dir.join(format!("claude-hooks-{}.json",&hash[..24]));
    let path=file.to_str()?;
    if path.contains(['"','%','&','|','!','^','<','>','\r','\n']){return None}
    if !file.exists(){let _=files::create(&file,&data);}
    (files::read(&file,8192).ok()??==data).then(||path.to_string())
}

pub(crate) fn configure(req:&mut V){
    if !req["args"].as_array().is_some_and(|a|a.iter().all(|v|v!="--settings"&&!text(v).starts_with("--settings="))){return}
    if let Some(path)=settings(&req["env"]){
        if let Some(args)=req["args"].as_array_mut(){args.extend([json!("--settings"),json!(path)])}
    }
}


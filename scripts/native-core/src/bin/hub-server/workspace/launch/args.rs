use super::*;
pub(super) fn apply(req:&mut V,dirs:&[V])->Result<&'static str>{
    let cli=text(&req["meta"]["agent"]).to_owned();
    let cmd=Path::new(text(&req["cmd"])).file_name().and_then(|n|n.to_str()).ok_or(INVALID)?.to_ascii_lowercase();
    let args=req["args"].as_array_mut().ok_or(INVALID)?;
    if args.iter().any(|a|matches!(text(a),"--dangerously-bypass-approvals-and-sandbox"|
        "--dangerously-skip-permissions"|"--allow-dangerously-skip-permissions"|"--yolo"|
        "--permission-mode=bypassPermissions"|"bypassPermissions")){return Err("FOLDERS_PERMISSION_BYPASS")}
    if !matches!(cli.as_str(),"codex"|"agy"|"claude"){
        req["env"]["HUB_REFERENCE_DIRS_JSON"]=json!(serde_json::to_string(dirs).map_err(|_|INVALID)?);
        return Ok("env")
    }
    if matches!(cmd.as_str(),"cmd"|"cmd.exe"|"wsl"|"wsl.exe")||[".cmd",".bat",".ps1"].iter().any(|e|cmd.ends_with(e)){
        return Err("FOLDERS_UNSUPPORTED")
    }
    if !dirs.is_empty(){
        if cli=="claude"{
            args.push(json!("--add-dir"));
            args.extend_from_slice(dirs);
        }else{
            let at=usize::from(args.first().is_some_and(|v|v=="--no-daemon"));
            args.splice(at..at,dirs.iter().flat_map(|p|[json!("--add-dir"),p.clone()]));
        }
    }
    Ok("native")
}

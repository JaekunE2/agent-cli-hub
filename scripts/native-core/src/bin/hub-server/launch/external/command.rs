use super::*;
use std::process::Command;
pub(super) fn validate(b:&mut V)->Result<bool,Reply>{
    let args=b.as_object_mut().ok_or_else(invalid)?;
    let ide=args.remove("ide").unwrap_or(json!(false));
    let mode=args.remove("openMode").unwrap_or(json!("external"));
    if !ide.is_boolean()||!matches!(text(&mode),"external"|"ide")||args.keys().any(|key|!matches!(key.as_str(),
        "kind"|"account"|"model"|"effort"|"serviceTier"|"resume"|"cwd"|"skipPermissions"|"admin"|"title")){
        return Err(invalid())
    }
    if b["admin"]==true{return Err(forbidden())}
    prepare::validate(b,false)?;
    Ok(ide==true||mode=="ide")
}
fn editor(kind:&str)->Result<PathBuf,Reply>{
    let apps=if kind=="cursor"{["Programs/Cursor/Cursor.exe","Programs/Microsoft VS Code/Code.exe"]}
        else{["Programs/Microsoft VS Code/Code.exe","Programs/Cursor/Cursor.exe"]};
    for var in ["LOCALAPPDATA","ProgramFiles","ProgramFiles(x86)"]{
        let Some(base)=std::env::var_os(var).map(PathBuf::from).filter(|p|p.is_absolute())else{continue};
        for p in apps{
            let file=base.join(if var=="LOCALAPPDATA"{p}else{&p[9..]});
            if file.is_file(){return Ok(file)}
        }
    }
    Err(error("EDITOR_MISSING","설치된 VS Code 또는 Cursor 실행 파일을 찾지 못했습니다."))
}
pub(super) fn build(spec:&V,ide:bool)->Result<Command,Reply>{
    let dir=Path::new(text(&spec["cwd"]));
    let exe=if ide{editor(text(&spec["meta"]["kind"]))?}else{PathBuf::from(text(&spec["cmd"]))};
    if !exe.is_absolute()||!dir.is_absolute()||!exe.is_file(){return Err(invalid())}
    let mut cmd=Command::new(exe);
    cmd.current_dir(dir).env_clear();
    for (name,v) in spec["env"].as_object().ok_or_else(invalid)?{
        if !name.starts_with("ACH_")&&!name.starts_with("HUB_"){
            cmd.env(name,v.as_str().ok_or_else(invalid)?);
        }
    }
    if ide{cmd.arg(dir);}else{
        for a in spec["args"].as_array().ok_or_else(invalid)?{
            let arg=a.as_str().ok_or_else(invalid)?;
            if arg.contains(['\r','\n','&','|','<','>','%','!','^']){return Err(invalid())}
            cmd.arg(arg);
        }
    }
    Ok(cmd)
}

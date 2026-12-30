use super::*;
mod merge;

pub(super) fn snippet()->Result<V>{
    let exe=std::env::current_exe().map_err(|_|IO)?;
    let raw=exe.to_str().ok_or(IO)?.strip_prefix(r"\\?\").unwrap_or(exe.to_str().ok_or(IO)?);
    let path=files::absolute(raw).map_err(|_|IO)?;
    if raw.contains(['"', '$','%', '`', '&', '|', '!', '^', '<', '>']){return Err(INVALID)}
    let cmd=format!("\"{}\" --report-tool",raw.replace('\\',"/"));
    let mut settings=json!({});
    merge::into(&mut settings,&cmd,"")?;
    Ok(json!({"ok":true,"scriptPath":path,"command":cmd,"claudeSettings":settings}))
}
pub(super) fn apply()->Result<V>{
    static GLOBAL:Mutex<()>=Mutex::new(());
    let _guard=GLOBAL.lock().map_err(|_|IO)?;
    let home=std::env::var(if cfg!(windows){"USERPROFILE"}else{"HOME"}).map_err(|_|IO)?;
    let dir=files::absolute(&home).map_err(|_|IO)?.join(".claude");
    files::ensure(&dir).map_err(|_|IO)?;
    let path=dir.join("settings.json");
    let old=files::read(&path,2*1024*1024).map_err(|_|IO)?;
    let mut settings=match &old{
        None=>json!({}),
        Some(data)=>serde_json::from_slice(data.strip_prefix(&[239,187,191]).unwrap_or(data)).map_err(|_|CONFLICT)?
    };
    let prior=std::env::current_dir().map_err(|_|IO)?.join("hook-reporter.js");
    let legacy=format!("node \"{}\"",prior.to_str().ok_or(IO)?.replace('\\',"/"));
    let changed=merge::into(&mut settings,text(&snippet()?["command"]),&legacy)?;
    let result=json!({"ok":true,"path":path,"changed":changed});
    if !changed{return Ok(result)}
    let data=serde_json::to_vec_pretty(&settings).map_err(|_|IO)?;
    match old{
        Some(previous)=>{
            let bak=dir.join(format!("settings.json.{}.bak",now()));
            files::create(&bak,&previous).map_err(|_|IO)?;
            files::edit(&path,&data,&previous).map_err(|_|CONFLICT)?;
        }
        None=>files::create(&path,&data).map_err(|_|CONFLICT)?
    }
    Ok(result)
}

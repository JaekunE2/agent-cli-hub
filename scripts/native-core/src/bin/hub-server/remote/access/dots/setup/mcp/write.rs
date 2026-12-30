use super::*;
struct Plan{file:PathBuf,old:Option<Vec<u8>>,text:String}
fn plan(id:&str,name:&str,bin:&Path,home:&Path)->Result<Plan>{
    let p=path(id)?;
    let dir=p.parent().ok_or(IO)?;
    files::directory(dir).map_err(|_|IO)?;
    let old=files::read(&p,2<<20).map_err(|_|IO)?;
    let raw=std::str::from_utf8(old.as_deref().unwrap_or_default()).map_err(|_|IO)?;
    let text=edit::update(id,raw.trim_start_matches('\u{feff}'),name,bin,home)?;
    Ok(Plan{file:p,old,text})
}
fn save(p:&Plan)->Result<()>{
    let dir=p.file.parent().ok_or(IO)?;
    let data=p.text.as_bytes();
    match &p.old{
        None=>{
            let mut missing=vec![];
            for folder in dir.ancestors(){
                if files::directory(folder).map_err(|_|IO)?{break}
                missing.push(folder)
            }
            for folder in missing.iter().rev(){files::ensure(folder).map_err(|_|IO)?}
            files::create(&p.file,data).map_err(|_|CHANGED)
        }
        Some(old) if old==data=>Ok(()),
        Some(old)=>{
            let backup=dir.join(format!(".dots-mcp-backup-{}",secret()?));
            files::create(&backup,old).map_err(|_|IO)?;
            files::edit(&p.file,data,old).map_err(|_|CHANGED)
        }
    }
}
pub(in super::super) fn register(a:&V,b:&V)->Result<V>{
    let name=b["name"].as_str().unwrap_or("chatgpt-dot");
    let bin=profiles::bin("chatgpt-dot-cli-mcp")?;
    if !profiles::mcp_name(name)||!profiles::clean(&bin){return Err(INVALID)}
    let home=profiles::checked(text(&a["codexHome"]))?;
    let _g=WRITE.lock().map_err(|_|IO)?;
    let ids=match b["client"].as_str().unwrap_or("all"){
        "all"=>vec!["claude","codex","agy"],v=>vec![v]
    };
    let plans=ids.iter().map(|id|plan(id,name,&bin,&home)).collect::<Result<Vec<_>>>()?;
    let mut records=vec![];
    for (id,p) in ids.iter().zip(plans.iter()){
        save(p)?;
        records.push(json!({"client":id,"ok":true,"name":name}));
    }
    Ok(json!({"ok":true,"results":records,"status":status()?}))
}

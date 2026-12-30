use super::*;

pub fn configure(doc:&mut V,b:&V)->Result<()>{
    let old=doc["agent"].clone();
    let agent=b.get("agent").unwrap_or(&old);
    let switched=agent!=&old;
    if switched || old!="local" {
        if b["previousAccount"]!=doc["account"]{return Err(CONFLICT)}
        if agent!="local" && !cli::supports(text(agent)){return Err(UNSUPPORTED)}
        if doc["projectReadOnly"]==true {return Err(cli::DENIED)}
        if !switched && doc["account"]==b["account"] && b.get("model").is_none() && b.get("effort").is_none(){
            return Ok(())
        }
        if switched{
            for message in doc["messages"].as_array_mut().ok_or(IO)? {
                if message["role"]=="assistant" && message.get("agent").is_none(){message["agent"]=old.clone()}
            }
            let record=doc.as_object_mut().ok_or(IO)?;
            for key in ["model","effort","serverId","workspaceDirs","fullFolderAccess","editScope","commandScope"]{record.remove(key);}
            doc["agent"]=agent.clone();
        }
        doc.as_object_mut().ok_or(IO)?.remove("nativeId");
        doc["handoff"]=json!(agent!="local" && !rows(&doc["messages"]).is_empty());
        let error=text(&doc["error"]);
        if doc["status"]=="failed" && !error.is_empty() && !error.starts_with("이전 실행 · "){
            doc["error"]=json!(format!("이전 실행 · {error}"));
        }
    }
    bind(doc,b)?;
    doc["settingsRevision"]=json!(num(&doc["settingsRevision"])+1);
    doc["updatedAt"]=json!(now());
    Ok(())
}

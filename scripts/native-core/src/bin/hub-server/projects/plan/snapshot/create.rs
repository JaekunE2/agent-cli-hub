use super::*;
pub(in crate::projects::plan) fn prepare(p:&mut V,b:&V)->Result<Staged>{
    let id=text(&p["id"]);
    if id.is_empty()||id.len()>80||!id.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'-'|b'_')){return Err(invalid())}
    let restore=b.get("restoreVersion").is_some();
    let num=text(&b[if restore{"restoreVersion"}else{"snapshotVersion"}]);
    paths::number(num)?;
    let source=text(&b["sourceVersion"]);
    let orig=rows(&p["versions"]);
    let existing=orig.iter().position(|v|v["number"]==num);
    if restore!=existing.is_some(){return Err(stale())}
    let mut stage=Staged::default();
    let root=root()?;
    let mut item=if let Some(i)=existing{orig[i].clone()}else{
        let goal=[&b["versionGoal"],&p["goal"],&p["name"]].into_iter().map(|v|text(v).trim())
            .find(|s|!s.is_empty()&&s.encode_utf16().count()<=6000).ok_or_else(invalid)?;
        json!({"number":num,"goal":goal,"createdAt":crate::usage::millis()})
    };
    let (cwd,commit)=if restore{
        if !paths::key(text(&item["snapshotId"]))||!text(&item["workspace"]).is_empty(){return Err(stale())}
        build::version::locate(p,&item,true)?
    }else if b["sourceFileRun"].is_object(){run_folder(&root,p,&b["sourceFileRun"])?}
    else{
        let prev=if source.is_empty(){&V::Null}else{orig.iter().find(|r|r["number"]==source).ok_or_else(invalid)?};
        build::version::locate(p,prev,true)?
    };
    let mut src=files::absolute(&cwd).map_err(|_|invalid())?;
    if !files::directory(&src).map_err(|_|io())?{return Err(io())}
    if !restore{
        let dir=paths::make(&root,id,num,"snapshots",&src)?;
        if commit.is_empty(){copy::tree(&src,dir.path())?}else{git::write(&cwd,&commit,dir.path())?}
        src=dir.path().into();
        item["snapshotId"]=json!(src.file_name().and_then(|s|s.to_str()).ok_or_else(io)?);
        stage.0.push(dir);
    }
    if restore||b["openWorkspace"]==true||b["plannedTasks"].is_array()||b["sourceFileRun"].is_object(){
        let dir=paths::make(&root,id,num,"workspaces",&src)?;
        copy::tree(&src,dir.path())?;
        item["workspace"]=json!(dir.path());
        stage.0.push(dir)
    }
    if p["versions"].is_null(){p["versions"]=json!([])}
    let list=p["versions"].as_array_mut().ok_or_else(invalid)?;
    if let Some(i)=existing{list[i]=item}else{list.push(item)}
    Ok(stage)
}

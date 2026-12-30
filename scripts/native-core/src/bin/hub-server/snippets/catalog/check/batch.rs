use super::*;
static JOB:Mutex<Option<(PathBuf,V)>>=Mutex::new(None);
pub fn job(root:PathBuf,start:bool)->R<V>{
    let mut current=JOB.lock().map_err(|_|IO)?;
    if let Some((path,job))=current.as_ref(){
        if path==&root && (!start||job["running"]==true){return Ok(json!({"job":job}))}
    }
    let last=folder(&root).join("last.json");
    if !start{
        let mut job=File::open(last)?.read()?.unwrap_or_default();
        if job["rows"].is_array(){job["running"]=json!(false)}else{job=V::Null}
        return Ok(json!({"job":job}))
    }
    let job=json!({"running":true,"total":0,"rows":[],"started":crate::usage::millis()});
    let _guard=RUN.try_lock().map_err(|_|BUSY)?;
    *current=Some((root.clone(),job.clone()));
    drop(_guard);
    std::thread::spawn(move||{
        let Ok(_run)=RUN.lock()else{return};
        let result=execute(&root);
        let _=update(|v|{
            v["running"]=json!(false);
            v["current"]=json!("");
            v["finished"]=json!(crate::usage::millis());
            if let Err((_,msg))=result{v["error"]=json!(msg)}
            if File::open(last).and_then(|f|f.save(v)).is_err(){v["error"]=json!(IO.1)}
        });
    });
    Ok(json!({"job":job}))
}
fn update(f:impl FnOnce(&mut V))->R<()>{
    let mut item=JOB.lock().map_err(|_|IO)?;
    f(&mut item.as_mut().ok_or(IO)?.1);
    Ok(())
}
fn execute(root:&Path)->R<()>{
    let path=root.join("skills");
    let mut left=4096;
    let mut items=vec![];
    for n in names(&path)?{
        if !enabled(root,&n)?{continue}
        let count=items.len();
        snapshot::targets(&path,Path::new(&n),&mut left,&mut items)?;
        if count==items.len(){items.push(PathBuf::from(&n))}
    }
    update(|v|v["total"]=json!(items.len()))?;
    for id in items{
        let group=id.iter().next().and_then(|s|s.to_str()).ok_or(BAD)?;
        if !enabled(root,group)?{continue}
        let n=id.file_name().and_then(|s|s.to_str()).filter(|s|valid(s)).ok_or(BAD)?;
        update(|v|v["current"]=json!(n))?;
        let mut row=one(root,&id,None,false,true).unwrap_or_else(|(_,msg)|json!({"error":msg}));
        if !enabled(root,group)?{continue}
        row["group"]=json!(group);row["name"]=json!(n);
        update(|v|if let Some(list)=v["rows"].as_array_mut(){list.push(row)})?
    }
    Ok(())
}

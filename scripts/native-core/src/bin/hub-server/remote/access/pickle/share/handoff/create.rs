use super::*;
fn capacity(d:&V)->Result<()>{
    if rows(&d["items"]).iter().filter(|x|matches!(text(&x["status"]),"approval"|"opening"|"running")).count()>=3{
        return Err((Code::TOO_MANY_REQUESTS,"진행 중인 인계 3건을 먼저 확인하세요."))
    }
    Ok(())
}
pub(super) fn submit(h:&Hub,b:&V,internal:bool)->Result<V>{
    let cfg=mode()?;
    let auto=cfg["sessions"]=="on";
    static CREATE:Mutex<()>=Mutex::new(());
    let guard=CREATE.lock().map_err(|_|IO)?;
    capacity(&all()?)?;
    let mut row=brief::parse(h,b)?;
    notice::prepare(&mut row,&cfg,b,internal);
    let task=if text(&b["task"]).is_empty(){
        tasks::change(h,"new",&json!({"title":row["title"],"text":brief::render(&row),"status":"doing"}))?["id"].clone()
    }else{
        let db=tasks::get()?;
        let t=tasks::find(&db,text(&b["task"]))?;
        if t["status"]=="dropped"{return Err(COLLISION)}
        t["id"].clone()
    };
    let entry=edit(h,|d|{
        capacity(d)?;
        let n=d["seq"].as_u64().unwrap_or(0).checked_add(1).ok_or(IO)?;
        let id=format!("H{n}");
        if find(d,&id).is_ok(){return Err(COLLISION)}
        d["seq"]=n.into();
        row["id"]=id.into();row["task"]=task;
        row["by"]=if internal{"hub"}else{"pickle"}.into();
        row["reports"]=json!([]);row["createdAt"]=iso().into();row["status"]="approval".into();
        d["items"].as_array_mut().ok_or(IO)?.push(row.clone());
        Ok(row)
    })?;
    drop(guard);
    if auto&&mode()?["sessions"]=="on"{return dispatch::decide(h,text(&entry["id"]),true)}
    if let Err(e)=approval::ask(h,&entry,&brief::render(&entry)){
        let _=dispatch::cancel(h,text(&entry["id"]));
        return Err(e)
    }
    Ok(entry)
}

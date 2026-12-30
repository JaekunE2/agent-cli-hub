use super::*;
mod choice;
pub(super) fn parse(d:&build::Draft,v:V,token:&str)->Result<V>{
    let items=rows(&v["tasks"]);
    let sub=d.parent.is_object();
    if items.len()<(if sub{2}else{1})||items.len()>d.max(){return Err(bad())}
    let mut ids:Vec<V>=vec![];
    let mut tasks=vec![];
    if sub{
        let mut parent=json!({"id":d.parent["id"],"title":"parent"});
        if let Some(paths)=d.parent.get("writePaths"){parent["writePaths"]=paths.clone()}
        tasks.push(parent)
    }
    for row in items{
        let id=crate::schedule_write::new_uuid().map_err(|_|bad())?;
        let before=row["after"].as_array().ok_or_else(bad)?;
        let mut after=vec![];
        for n in before{
            let n=n.as_u64().and_then(|i|i.checked_sub(1)).ok_or_else(bad)?;
            after.push(ids.get(n as usize).ok_or_else(bad)?.clone());
        }
        if !row["writePaths"].is_array()||text(&row["detail"]).encode_utf16().count()>1800{return Err(bad())}
        let mut item=view::pick(row,"title detail kind");
        item["id"]=json!(id);
        item["writePaths"]=row["writePaths"].clone();
        item["after"]=V::Array(after);
        if d.size=="detailed"{item["checks"]=row["checks"].clone()}
        if sub{item["parentId"]=d.parent["id"].clone()}
        ids.push(json!(id));
        tasks.push(item)
    }
    let raw=json!([{"id":"draft","name":"draft","cwd":d.cwd,"tasks":tasks}]);
    let mut checked=portable::clean(&raw,0).map_err(|_|bad())?["projects"][0]["tasks"].take();
    let cards=checked.as_array_mut().ok_or_else(bad)?;
    if sub{cards.remove(0);}
    let mut seen=HashSet::new();
    for (task,row) in cards.iter_mut().zip(items){
        choice::decorate(d,task,row,&mut seen)?;
        if sub{choice::inherit(d,task)}
    }
    let mut out=json!({"tasks":checked});
    if d.auto{out["autoSelection"]=json!({"agent":d.p["agent"],"available":!d.options.is_empty()})}
    let encoded=out.to_string();
    if clean(&encoded,token)!=encoded{return Err(bad())}
    Ok(out)
}

use super::*;
pub(super) fn put(entry:&mut V,key:&str,b:&V,manual:bool)->Result<V,Fail>{
    let path=text(&b["path"]);
    let path=metadata::safe(path)?;
    let name=path.to_str().ok_or_else(denied)?;
    let (_file,_)=metadata::inspect(&path)?.ok_or_else(changed)?;
    if !manual&&!visible(entry,name){return Ok(V::Null)}
    let mut pin=json!({"path":name,"title":b["title"].as_str().map(|s|s.chars().take(256).collect::<String>()),
        "addedAt":crate::usage::millis()});
    if let Some(id)=b.get("replacePin"){
        let mut found=rows(&entry["pinned"]).iter().enumerate().filter(|(_,p)|pin_id(key,p)==text(id));
        let (index,old)=found.next().ok_or_else(changed)?;
        let previous=text(&old["path"]);
        if found.next().is_some()||!visible(entry,previous)||metadata::inspect(&metadata::safe(previous)?)?.is_some()||
            rows(&entry["pinned"]).iter().any(|p|same(name,text(&p["path"]))){return Err(changed())}
        let mut linked=old.clone();
        linked["path"]=json!(name);
        if pin["title"].is_string(){linked["title"]=pin["title"].take()}
        pin=linked;
        entry["pinned"][index]=pin.clone();
    }else{
        let list=entry["pinned"].as_array_mut().ok_or_else(error)?;
        if !manual&&list.iter().any(|p|same(name,text(&p["path"]))){return Ok(json!(name))}
        list.retain(|p|!same(name,text(&p["path"])));
        list.insert(0,pin.clone());
    }
    entry["hidden"].as_array_mut().ok_or_else(error)?.retain(|v|!same(name,text(v)));
    Ok(json!({"ok":true,"path":name,"pinId":pin_id(key,&pin)}))
}
pub(super) fn hide(entry:&mut V,path:&str)->Result<V,Fail>{
    let pinned=entry["pinned"].as_array_mut().ok_or_else(error)?;
    if !pinned.iter().any(|p|same(path,text(&p["path"]))){return Err(denied())}
    pinned.retain(|p|!same(path,text(&p["path"])));
    if visible(entry,path){entry["hidden"].as_array_mut().ok_or_else(error)?.push(json!(path))}
    Ok(json!({"ok":true}))
}

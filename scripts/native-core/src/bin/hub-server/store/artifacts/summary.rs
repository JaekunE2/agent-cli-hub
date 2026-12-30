use super::*;
type Paths=HashMap<String,PathBuf>;

pub(crate) fn collect(add:&mut impl FnMut(V))->Paths{
    let mut paths=HashMap::new();
    let Some(policy)=crate::history::policy::read()else{return paths};
    let Some(V::Object(db))=storage::all()else{return paths};
    for (key,entry) in db{
        if key.starts_with("term:")||policy.hidden.contains(&key)||!entry["hidden"].is_array(){continue}
        for p in rows(&entry["pinned"]){
            let name=text(&p["path"]);
            if !visible(&entry,name){continue}
            let Ok(path)=metadata::safe(name)else{continue};
            let id=pin_id(&key,p);
            add(json!({"kind":"recent","id":key,"pinId":id,"at":p["addedAt"],
                "title":path.file_name().and_then(|n|n.to_str())}));
            paths.insert(id,path);
        }
    }
    paths
}
pub(crate) fn inspect(list:&mut[V],paths:&Paths){
    for r in list.iter_mut().filter(|v|v["kind"]=="recent"){
        let Some(p)=paths.get(text(&r["pinId"]))else{continue};
        let state=match metadata::inspect(p){
            Ok(Some(_))=>"pinned",Ok(None)=>"missing",Err(_)=>"unavailable"
        };
        r["state"]=state.into();
        r["result"]=(state=="pinned").into();
    }
}


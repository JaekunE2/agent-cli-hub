use super::*;
use std::path::PathBuf;
fn file(key:&str)->Result<PathBuf>{
    if key.len()!=32||!key.bytes().all(|b|b.is_ascii_hexdigit()&&!b.is_ascii_uppercase()){return Err(IO)}
    Ok(PathBuf::from(format!("data/group-wiki/{key}.json")))
}
pub(in crate::sessions) fn discard(data:&V,id:&str,key:&str){
    if list(&data["groups"]).iter().any(|g|g["wikiRef"]==key){return}
    let Ok(path)=file(key)else{return};
    let Ok(doc)=disk::File::open(&path)else{return};
    if doc.read().is_ok_and(|v|v.is_some_and(|v|v["id"]==id)){let _=doc.remove();}
}
pub(super) fn open(id:&str,write:bool)->Result<(Doc,Save)>{
    if !ident(id)||id.len()>64{return Err(NOT_FOUND)}
    let index=if write{Some(group::read()?)}else{None};
    let cached=if write{None}else{policy::load(GROUPS)};
    let data=index.as_ref().map(|(_,v)|v).or(cached.as_deref()).ok_or(IO)?;
    let i=list(&data["groups"]).iter().position(|g|g["id"]==id).ok_or(NOT_FOUND)?;
    let g=&data["groups"][i];
    let old=g["wikiRef"].clone();
    let prev=if old.is_null(){None}else{Some(disk::File::open(file(text(&old))?)?)};
    let mut source=if let Some(doc)=&prev{doc.read()?.ok_or(IO)?}else{json!({"id":id})};
    if !source.is_object(){return Err(IO)}
    source["noteAt"]=g["noteAt"].clone();
    if prev.is_none(){
        for key in ["note","noteFormat","wiki","wikiTrash","wikiVersions"]{
            source[key]=g[key].clone()
        }
    }else if !source["note"].is_string(){return Err(IO)}
    let doc=Doc::new(source,id,None)?;
    let save:Save=Box::new(move|doc|{
        let (file_index,mut data)=index.ok_or(IO)?;
        let g=&mut data["groups"][i];
        let key=crate::auth::random().map_err(|_|IO)?[..32].to_owned();
        let next=file(&key)?;
        let dest=disk::File::open(&next)?;
        if dest.read()?.is_some(){return Err(CONFLICT)}
        let mut body=doc.v.clone();
        for k in ["note","noteFormat","wiki","wikiTrash","wikiVersions"]{g.as_object_mut().ok_or(IO)?.remove(k);}
        g["wikiRef"]=json!(key);
        g["noteAt"]=body["noteAt"].take();
        g["hasNote"]=json!(!text(&body["note"]).is_empty()||!list(&body["wiki"]).is_empty());
        dest.save(&body)?;
        if let Err(e)=group::save(&file_index,&data){
            let _=std::fs::remove_file(next);
            return Err(e)
        }
        if let Some(doc)=prev.filter(|_|!list(&data["groups"]).iter().any(|g|g["wikiRef"]==old)){
            let _=doc.remove();
        }
        Ok(())
    });
    Ok((doc,save))
}

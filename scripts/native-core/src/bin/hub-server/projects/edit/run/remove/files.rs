use super::*;
use sessions::disk::File;

// Retain project metadata and its wiki for recovery unless the user selected permanent removal.
pub(super) fn detach(b:&V,key:&str)->Result<bool>{
    let _guard=sessions::WRITE.write().map_err(|_|IO)?;
    let (file,mut data)=transaction::open()?;
    ownership::project(&data,b)?;
    let id=text(&b["id"]);
    let mut docs=Vec::new();
    if b["deleteWiki"]==true{
        let path=format!("data/project-wiki/{key}.json");
        let doc=File::open(&path)?;
        if let Some(v)=doc.read()?{
            if v["id"]!=id{return Err(STALE)}
            let mut hashes=HashSet::new();
            for block in ["wiki","wikiVersions","wikiTrash"].iter().flat_map(|k|rows(&v[*k])){
                let Some(hash)=block["blob"].as_str()else{continue};
                if !hashes.insert(hash){continue}
                if hash.len()!=64||!hash.bytes().all(|b|b.is_ascii_hexdigit()){return Err(IO)}
                let f=File::open(format!("{path}.pages/{hash}.json"))?;
                if let Some(value)=f.read()?{
                    let body=value.as_str().ok_or(IO)?;
                    if crate::schedule::storage::digest(body.as_bytes())!=hash{return Err(IO)}
                    docs.push(f);
                }
            }
            docs.push(doc);
        }
    }
    let list=data["projects"].as_array_mut().ok_or(IO)?;
    let i=list.iter().position(|p|p["id"]==id).ok_or(STALE)?;
    let p=list.remove(i);
    let link=data["links"].as_object_mut().ok_or(IO)?.remove(id);
    let backup=File::open(format!("data/project-archive/{key}.json"))?;
    let saved=json!({"project":p,"link":link,"deleteWiki":b["deleteWiki"]==true});
    if let Some(prior)=backup.read()?{
        if prior!=saved{return Err(STALE)}
    }else{backup.save(&saved)?}
    file.save(&data)?;
    store::invalidate();
    Ok(docs.into_iter().filter_map(|f|f.remove().err()).count()>0)
}

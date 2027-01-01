use super::*;
mod commit;
pub(super) use commit::save as restore;
pub fn change(root:&Path,b:&V,skill:bool)->R<()>{
    let action=s(b,"action");
    if !skill && action=="save-shared"{
        let p=root.join("harness/shared.md");
        let old=text(&p)?;
        return put(&p,b["shared"].as_str().ok_or(BAD)?,old.as_deref())
    }
    let mut n=name(b)?.to_owned();
    if !skill && !rule(&n){n.push_str(".md")}
    if !valid(&n){return Err(BAD)}
    let key=if skill{"skills"}else{"rules"};
    let dir=root.join(if skill{key}else{"harness/rules"});
    let dest=dir.join(&n);
    let path=if skill{dest.join("SKILL.md")}else{dest.clone()};
    let (file,mut meta)=object(root.join("manifest.json"))?;
    if !meta[key].is_null() && !meta[key].is_object(){return Err(IO)}
    let old=text(&path)?;
    let exists=names(&dir)?.into_iter().find(|f|f.to_lowercase()==n.to_lowercase());
    if exists.as_ref().is_some_and(|v|v!=&n||b["createOnly"]==true) ||
        b.get("baseContent").is_some_and(|v|v.as_str()!=old.as_deref()||!v.is_string()){
        return Err(STALE)
    }
    if skill&&action=="delete" || !skill&&action=="delete-rule"{
        return commit::remove(root,&dest,skill,&n,file,meta)
    }
    if skill && action!="save" || !skill && action!="save-rule"{return Err(BAD)}
    let nested=skill&&old.is_none()&&b.get("content").is_none()&&exists.is_some();
    let body=match b.get("content"){
        None if nested=>{
            let mut found=vec![];
            let mut remaining=512;
            check::snapshot::targets(&dir,Path::new(&n),&mut remaining,&mut found)?;
            if found.is_empty(){return Err(MISS)}
            ""
        }
        None=>old.as_deref().ok_or(MISS)?,
        Some(v)=>v.as_str().ok_or(BAD)?,
    };
    if skill && !nested && (b["createOnly"]==true||old.is_none()){
        let info=frontmatter::parse(body);
        if info.name!=n || info.description.is_empty(){return Err(BAD)}
    }
    if !meta[key][&n].is_null() && !meta[key][&n].is_object(){return Err(IO)}
    if skill{
        if let Some(list)=meta["removedSkills"].as_array_mut(){
            list.retain(|v|!v.as_str().is_some_and(|x|x.to_lowercase()==n.to_lowercase()))
        }
        if let Some(required)=b.get("requiredMcps"){
            let (_,all)=object(root.join("mcp/servers.json"))?;
            let mut keys=vec![];
            for id in required.as_array().ok_or(BAD)?{
                let id=id.as_str().filter(|id|all.get(*id).is_some()).ok_or(BAD)?;
                if !keys.contains(&id){keys.push(id)}
            }
            meta[key][&n]["requiredMcps"]=json!(keys)
        }
    }
    meta[key][&n]["enabled"]=json!(b["enabled"]!=false);
    meta[key][&n]["targets"]=targets(b,skill);
    if nested{return file.save(&meta)}
    commit::save(&path,body,old.as_deref(),file,&meta)
}

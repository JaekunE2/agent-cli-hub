use super::*;
use std::path::PathBuf;
fn project_exists(id:&str)->Result<bool>{
    let raw=policy::load("data/projects.json").ok_or(IO)?;
    let rows=raw.as_array().map(Vec::as_slice).unwrap_or_else(||list(&raw["projects"]));
    Ok(rows.iter().any(|p|p["id"]==id))
}
fn blobs(v:&V)->HashSet<String>{
    LISTS.into_iter().flat_map(|k|list(&v[k])).map(|p|text(&p["blob"]))
        .filter(|s|blocks::valid(s)).map(String::from).collect()
}
pub(super) fn open(id:&str)->Result<(Doc,Save)>{
    if !ident(id)||id.len()>80||!project_exists(id)?{
        return Err((Code::NOT_FOUND,"프로젝트를 찾을 수 없습니다."))
    }
    let name=format!("data/project-wiki/{}.json",blocks::hash(id));
    let dir=PathBuf::from(format!("{name}.pages"));
    let file=disk::File::open(name)?;
    let v=file.read()?.unwrap_or_else(||json!({"id":id,"note":"","wiki":[],"wikiVersions":[]}));
    if !v["wiki"].is_array()||!v["wikiVersions"].is_array()||
        v.get("formatVersion").is_some_and(|v|v!=1&&v!=2){return Err(IO)}
    let before=blobs(&v);
    let doc=Doc::new(v,id,Some(dir.clone()))?;
    let save:Save=Box::new(move|doc|{
        let mut data=doc.v.clone();
        for k in LISTS{
            for page in data[k].as_array_mut().ok_or(IO)?{
                blocks::pack(page,&dir,k=="wiki")?
            }
        }
        data["formatVersion"]=json!(2);
        if !project_exists(text(&data["id"]))?{return Err(CONFLICT)}
        file.save(&data)?;
        for old in before.difference(&blobs(&data)){
            let path=dir.join(format!("{old}.json"));
            if disk::File::open(&path).is_ok(){let _=std::fs::remove_file(path);}
        }
        Ok(())
    });
    Ok((doc,save))
}

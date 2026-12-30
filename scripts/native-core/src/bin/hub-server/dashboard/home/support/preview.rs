use super::*;
use sha2::{Digest,Sha256};
mod scope;
pub(crate) fn workspace_dir(b:&V,terms:&[V])->Option<PathBuf>{scope::resolve(b,terms).ok().map(|v|v.dir)}
mod node_app;
mod site;
mod api;
mod download;
pub(crate) use download::request;
mod player;
mod reports;
mod sessions_live;
pub(crate) use sessions_live::shutdown;
pub(crate) use api::dispatch;
const MISSING:StatusCode=StatusCode::NOT_FOUND;
fn read(key:&str)->Result<V>{
    let path=format!("data/preview-history/{key}.json");
    Ok(sessions::disk::File::open(path).and_then(|f|f.read()).map_err(|e|e.0)?.unwrap_or(V::Null))
}
fn hash(v:V)->String{
    crate::hex(&Sha256::digest(v.to_string().as_bytes()))
}
pub(super) fn get(b:&V,terms:&[V])->Result<V>{
    match text(&b["op"]){
        "setup"=>return site::setup(b,terms),
        "history"|"report"=>{},
        _=>return Err(StatusCode::NOT_IMPLEMENTED)
    }
    let mut entries=vec![];
    let scope=scope::resolve(b,terms)?;
    for key in &scope.keys{
        let list=read(key)?;
        if !list.is_null()&&!list.is_array(){return Err(IO)}
        if b["op"]=="report"{
            let id=text(&b["id"]);
            if id.len()!=36||!id.bytes().all(|c|c.is_ascii_hexdigit()||c==b'-'){return Err(BAD)}
            let Some(row)=rows(&list).iter().find(|r|r["id"]==id) else{continue};
            if row["videoOnly"]==true{return Ok(json!({"results":[]}))}
            let data=read(id)?;
            if data["key"]!=*key||!data["results"].is_array(){return Err(CONFLICT)}
            return Ok(json!({"results":data["results"]}))
        }
        for row in rows(&list).iter().filter(|v|v.is_object()){
            let mut entry=row.clone();
            entry["replayable"]=reports::available(key,text(&row["id"])).into();
            entries.push(entry);
        }
    }
    if b["op"]=="report"{return Err(MISSING)}
    entries.sort_by_key(|r|std::cmp::Reverse(r["at"].as_u64().unwrap_or(0)));
    let total=entries.len();
    let start=b["offset"].as_u64().unwrap_or(0).min(total as u64) as usize;
    let mut reply=json!({"reports":&entries[start..(start+10).min(total)],"total":total,
        "active":[],"resumable":[],"readOnly":false});
    sessions_live::history(&scope.keys,&mut reply);
    Ok(reply)
}

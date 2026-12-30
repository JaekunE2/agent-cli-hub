use super::*;
mod plan;
mod run;
mod worker;
mod mentions;
pub(in crate::remote::access::pickle) use mentions::expand;
pub(in crate::remote::access::pickle) use worker::start;
pub(super) use worker::wake;
pub(super) fn mode(v:&V)->&'static str{
    match v["stt"].as_str().unwrap_or(if v["stt"]==false{"off"}else{"auto"}).trim().to_ascii_lowercase().as_str(){
        "off"|"no"|"0"|"false"=>"off",""|"auto"|"on"|"1"|"true"|"yes"=>"auto",_=>"command"
    }
}
fn set(item:&V,next:V)->Result<()>{
    let _g=WRITE.lock().map_err(|_|IO)?;
    let f=file("files.json")?;
    let mut db=filelist()?;
    let row=db["items"].as_array_mut().ok_or(IO)?.iter_mut().find(|v|v["id"]==item["id"]).ok_or(ABSENT)?;
    if row["path"]!=item["path"]||row["size"]!=item["size"]{return Err(COLLISION)}
    row["transcript"]=next;
    f.save(&db)
}
fn done(item:&V,p:&Path)->Result<()>{
    if !p.starts_with(root()?.join("stt"))||!checked::directory(p.parent().ok_or(IO)?).unwrap_or(false){return Err(DENY)}
    let raw=checked::read(p,4<<20).map_err(|_|IO)?.ok_or(ABSENT)?;
    let n=std::str::from_utf8(&raw).map_err(|_|IO)?.chars().count();
    set(item,json!({"status":"done","at":iso(),"path":p,"chars":n}))?;
    let _=tasks::transcript(item,n);
    Ok(())
}

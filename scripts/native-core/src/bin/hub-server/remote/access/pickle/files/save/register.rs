use super::*;
fn kind(name:&str)->&'static str{
    match name.rsplit('.').next().unwrap_or("").to_ascii_lowercase().as_str(){
        "png"|"jpg"|"jpeg"|"gif"|"bmp"|"webp"|"heic"|"heif"=>"image",
        "m4a"|"mp3"|"aac"|"wav"|"ogg"|"oga"|"flac"|"opus"|"amr"|"3gp"=>"audio",
        "mov"|"mp4"|"webm"|"m4v"|"ogv"=>"video",
        _=>"file",
    }
}
pub(super) fn write(name:&str,raw:&[u8],task:&str,note:String,remote:bool)->Result<V>{
    let _guard=WRITE.lock().map_err(|_|IO)?;
    let f=file("files.json")?;
    let mut db=filelist()?;
    let n=db["seq"].as_u64().unwrap_or(0).checked_add(1).ok_or(IO)?;
    let id=format!("F{n}");
    if get(&db,&id).is_ok(){return Err(COLLISION)}
    let files=root()?.join("files");
    let folder=files.join(chrono::Utc::now().format("%Y%m%d").to_string());
    checked::ensure(&files).and_then(|_|checked::ensure(&folder)).map_err(|_|IO)?;
    let dest=folder.join(format!("{}_{}_{}",id,&secret()?[..12],name));
    checked::create(&dest,raw).map_err(|_|IO)?;
    let mut row=json!({"id":id,"name":name,"kind":kind(name),"size":raw.len(),"path":dest,
        "at":iso(),"by":if remote{"pickle"}else{"me"}});
    if row["kind"]=="audio"&&stt::mode(&settings::load()?)!="off"{
        row["transcript"]=json!({"status":"queued","at":iso()})
    }
    if !task.is_empty(){row["task"]=task.into()}
    if !note.is_empty(){row["note"]=note.into()}
    db["seq"]=n.into();
    db["items"].as_array_mut().ok_or(IO)?.push(row.clone());
    f.save(&db)?;
    Ok(row)
}

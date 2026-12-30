use super::*;
pub(super) mod validate;
mod save;
pub(super) fn id(s:&str)->bool{
    !s.is_empty()&&s.len()<=32&&!s.eq_ignore_ascii_case("local")&&
        s.bytes().all(|c|c.is_ascii_alphanumeric()||b"_-".contains(&c))
}
fn slug(b:&V,entries:&[V])->Result<String>{
    let id=text(&b["id"]);
    if !id.is_empty(){return self::id(id).then(||id.to_owned()).ok_or(BAD)}
    let host=text(&b["ssh"]).rsplit('@').next().unwrap_or("");
    let raw=if text(&b["name"]).trim().is_empty(){host}else{text(&b["name"])};
    let base=raw.split(|c:char|!c.is_ascii_alphanumeric()&&c!='_').filter(|s|!s.is_empty())
        .collect::<Vec<_>>().join("-").chars().take(24).collect::<String>().to_ascii_lowercase();
    let base=if self::id(&base){base.as_str()}else{"remote-pc"};
    (1..10000).map(|n|if n==1{base.to_string()}else{format!("{base}-{n}")})
        .find(|id|!entries.iter().any(|s|s["id"]==*id)).ok_or(BAD)
}
pub(super) fn write(b:&V,active:&[V])->Result<V>{
    let _lock=UPDATE.lock().map_err(|_|IO)?;
    let cfg=&servers::config()?["gpu"];
    let file=File::open(servers::PATH)?;
    let mut data=servers::read(&file)?;
    let all=servers::all(cfg)?;
    let key=slug(b,&all)?;
    let prev=all.iter().find(|s|s["id"]==key);
    let remove=b["action"]=="delete";
    if remove&&(!id(text(&b["id"]))||prev.is_none()){return Err(MISSING)}
    if active.iter().any(|s|s["meta"]["remoteRun"]["hostId"]==key&&s["exited"].is_null()){
        return Err((Code::CONFLICT,"이 서버에서 작업이 진행 중입니다."))
    }
    let list=data["servers"].as_array_mut().ok_or(IO)?;
    if list.iter().filter(|s|s["id"]==key).count()>1{return Err(CHANGED)}
    list.retain(|s|s["id"]!=key);
    if !remove{list.push(save::entry(b,&key,prev)?)}
    let removed=data["removedIds"].as_array_mut().ok_or(IO)?;
    removed.retain(|s|*s!=key);
    if remove&&rows(&cfg["servers"]).iter().any(|s|s["id"]==key){removed.push(key.clone().into())}
    file.save(&data)?;
    probe::forget(&key);
    Ok(json!({"ok":true,"id":key}))
}

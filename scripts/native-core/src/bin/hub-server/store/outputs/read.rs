use super::*;

pub(super) fn load(app:&V,name:&str,view:bool)->Result<(V,Vec<u8>),Fail>{
    filename(name)?;
    let entry=scan::collect(app,view)?.into_iter().find(|r|name=="latest"||r["name"]==name).ok_or_else(missing)?;
    let path=Path::new(text(&entry["path"]));
    if !safe::directory(path.parent().ok_or_else(denied)?).unwrap_or(false){return Err(denied())}
    if entry["size"].as_u64().is_none_or(|n|n>8*1024*1024){
        return Err(fail(Code::PAYLOAD_TOO_LARGE,"미리보기는 8 MiB까지 지원합니다."))
    }
    let bytes=file::read(path,&entry,true).ok_or_else(||fail(Code::CONFLICT,"산출물이 변경되었습니다."))?;
    Ok((entry,bytes))
}
fn protect(v:&mut V){
    static KEY:std::sync::LazyLock<regex::Regex>=std::sync::LazyLock::new(||
        regex::Regex::new(r"(?i)password|passwd|api[_-]?key|secret|token|credential|authorization|private[_-]?key").unwrap());
    match v{
        V::Array(rows)=>rows.iter_mut().for_each(protect),
        V::Object(fields)=>for (k,value) in fields{
            if KEY.is_match(k){*value=json!("[REDACTED]")}else{protect(value)}
        },
        V::String(s) if s.len()>=12=>*s=crate::redaction::clean(s,""),
        _=>{}
    }
}

pub(super) fn data(app:&V,q:&Params)->Reply{
    let name=q.get("file").filter(|s|!s.is_empty()).map_or("latest",String::as_str);
    let (entry,bytes)=load(app,name,false)?;
    let mut data=disk::parse(&bytes).ok_or_else(||fail(Code::INTERNAL_SERVER_ERROR,"JSON 파싱 실패"))?;
    protect(&mut data);
    if let Some(items)=data.get_mut("items").and_then(V::as_array_mut){
        if let Some(term)=q.get("q").map(|s|s.trim().to_lowercase()).filter(|s|!s.is_empty()){
            items.retain(|item|item.to_string().to_lowercase().contains(&term))
        }
        if let Some(limit)=q.get("limit").and_then(|s|s.parse::<usize>().ok()).filter(|n|*n>0){
            items.truncate(limit)
        }
    }
    Ok(Json(json!({"file":entry["name"],"path":entry["path"],"mtime":entry["mtime"],"data":data})))
}

use super::*;
fn changed(old:Option<&[u8]>)->Fail{
    let mut msg=fail(Code::CONFLICT,"파일이 변경되었습니다. 현재 내용을 확인하세요.");
    let v=&mut msg.1.0;
    v["conflict"]=json!(true);
    if let Some(b)=old{v["currentHash"]=json!(digest(b))}else{v["missing"]=json!(true)}
    msg
}
pub(super) fn save(r:&Root,f:&File,q:&V,bytes:&[u8])->Result<V>{
    if bytes.len()>2*MIB{return Err(fail(Code::PAYLOAD_TOO_LARGE,"저장 가능한 최대 크기는 2MB입니다."))}
    if std::str::from_utf8(bytes).is_err()||bytes.contains(&0){return Err(bad())}
    let old=files::read(&f.full,2*MIB).map_err(|_|io())?;
    let hash=text(&q["expectedHash"]);
    let stamp=q["expectedMtimeMs"].as_f64().map(|t|t.round() as u64);
    if q["force"]==true&&r.remote{return Err(denied())}
    if q["force"]!=true{
        let matches=match &old{
            None=>hash.is_empty()&&stamp.unwrap_or_default()==0,
            Some(b)=>q["expectedMissing"]!=true&&if !hash.is_empty(){hash==digest(b)}
                else{stamp.is_some_and(|ms|plain(&f.full).is_some_and(|m|read::mtime(&m)==ms))}
        };
        if !matches{return Err(changed(old.as_deref()))}
    }
    if let Some(data)=old.as_deref(){
        if std::str::from_utf8(data).is_err()||data.contains(&0){return Err(bad())}
        if bytes!=data{history::backup(r,f,data)?}
    }
    let mut parent=r.dir.clone();
    for n in f.rel.split('/').take(f.rel.matches('/').count()){
        parent.push(n);
        files::ensure(&parent).map_err(|_|io())?;
    }
    let result=if let Some(before)=old.as_deref(){
        files::edit(&f.full,bytes,before)
    }else{files::create(&f.full,bytes)};
    if result.is_err(){
        let now=files::read(&f.full,2*MIB).map_err(|_|io())?;
        return Err(if now!=old{changed(now.as_deref())}else{io()})
    }
    Ok(read::result(r,f,bytes,&plain(&f.full).ok_or_else(io)?))
}

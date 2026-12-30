use super::*;
use crate::library::files;
pub(super) fn ensure(name:&str)->Result<()>{
    let dir=files::absolute(name).map_err(|_|INVALID)?;
    if files::directory(&dir).map_err(|_|INVALID)?{return Ok(())}
    let base=std::env::current_dir().map_err(|_|IO)?.parent().ok_or(IO)?.join("projects");
    let sub=dir.strip_prefix(&base).map_err(|_|(StatusCode::BAD_REQUEST,"기존 폴더를 선택하거나 허브 프로젝트 폴더 아래에 만드세요."))?;
    files::ensure(&base).map_err(|_|IO)?;
    let mut next=base;
    for segment in sub{
        next.push(segment);
        files::ensure(&next).map_err(|_|IO)?;
    }
    Ok(())
}
pub(super) fn terminals(input:&V,prior:&V,terms:&[V],data:&V)->Result<V>{
    let list=input["termIds"].as_array().filter(|v|v.len()<=100).ok_or(INVALID)?;
    let mut out=vec![];
    for value in list{
        let id=text(value);
        if id.is_empty()||id.len()>80||!id.bytes().all(|c|c.is_ascii_alphanumeric()||c==b'-'){return Err(INVALID)}
        if !rows(&prior["termIds"]).contains(value){
            let terminal=terms.iter().find(|t|t["id"]==id&&t["exited"].is_null()&&t["operator"]!=true)
                .ok_or((StatusCode::CONFLICT,"연결할 터미널이 종료되었거나 바뀌었습니다."))?;
            if rows(&data["projects"]).iter().any(|other|other["id"]!=prior["id"]&&rows(&other["termIds"]).contains(value))
                ||!text(&terminal["sessionId"]).is_empty()&&data["links"].as_object().ok_or(IO)?.iter()
                    .any(|(key,link)|*key!=prior["id"]&&rows(&link["ids"]).contains(&terminal["sessionId"])){return Err(FROZEN)}
        }
        if !out.contains(value){out.push(value.clone())}
    }
    Ok(V::Array(out))
}

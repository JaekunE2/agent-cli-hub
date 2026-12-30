use super::*;
pub async fn save(State(h):State<Hub>,headers:HeaderMap,Json(b):Json<V>)->Reply{
    if !headers.contains_key("host")||!crate::sessions::local(&headers){
        return reply(Err((Code::FORBIDDEN,"플레이북 저장은 로컬 PC에서 실행하세요.")))
    }
    reply(tokio::task::spawn_blocking(move||write(&b,&h.auth.token)).await.unwrap_or(Err(IO)))
}
fn write(b:&V,token:&str)->Result<V,Fail>{
    let n=text(b,"slug");
    if !(2..=49).contains(&n.len())||n.starts_with('-')||n.ends_with('-')||
        !n.bytes().all(|c|c.is_ascii_lowercase()||c.is_ascii_digit()||c==b'-')||
        !catalog::valid_name(n){
        return Err(BAD)
    }
    let content=b["content"].as_str().filter(|v|!v.trim().is_empty()&&v.len()<=262144&&!v.contains('\0')).ok_or(BAD)?;
    if crate::redaction::clean(content,token)!=content{return Err((Code::BAD_REQUEST,"인증 정보를 제거한 후 다시 저장하세요."))}
    let _guard=WRITE.lock().map_err(|_|IO)?;
    let root=vault()?;
    let skills=root.join("skills");
    let dir=skills.join(n);
    for path in [&root,&skills,&dir]{files::ensure(path).map_err(|_|IO)?}
    let path=dir.join("SKILL.md");
    let changed=(Code::CONFLICT,"같은 이름의 스킬이 있습니다. 다른 이름을 선택하세요.");
    if let Some(old)=files::read(&path,262144).map_err(|_|IO)?{
        if content.as_bytes()!=old{
            if b["baseContent"].as_str().is_none_or(|base|base.as_bytes()!=old){return Err(changed)}
            files::edit(&path,content.as_bytes(),&old).map_err(|_|changed)?
        }
    }else{files::create(&path,content.as_bytes()).map_err(|_|changed)?}
    Ok(json!({"ok":true,"slug":n,"path":path}))
}

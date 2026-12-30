use super::*;
pub(super) fn own(c:&Client,t:&V)->bool{
    !c.term.is_empty()&&c.term==t["id"]||env::var("CLAUDE_PID").ok().is_some_and(|p|p!="0"&&p==t["pid"].to_string())
}
pub(super) fn label(t:&V)->String{
    let name=["customTitle","liveTitle","sessionName","title"].iter()
        .map(|k|text(&t[*k])).find(|s|!s.is_empty()).unwrap_or("");
    format!("t:{} {name}",text(&t["id"]))
}
pub(super) fn target<'a>(terms:&'a [V],key:&str)->Result<&'a V>{
    let key=key.trim().to_ascii_lowercase();
    let number=|s:&str|!s.is_empty()&&s.bytes().all(|b|b.is_ascii_digit());
    let id=key.strip_prefix('t').map(|s|s.strip_prefix(':').unwrap_or(s)).filter(|s|number(s));
    let pid=key.strip_prefix("c:").unwrap_or(&key);
    if key.is_empty(){return Err("터미널을 지정하세요. ccd ls".into())}
    let exact=terms.iter().any(|t|t["exited"].is_null()&&text(&t["sessionId"]).eq_ignore_ascii_case(&key));
    let mut hits=terms.iter().filter(|t|{
        if let Some(s)=id{return t["id"]==s}
        if !t["exited"].is_null(){return false}
        if number(pid)&&!exact{return t["pid"].as_u64().is_some_and(|n|n>0&&n.to_string()==pid)}
        let sid=text(&t["sessionId"]).to_ascii_lowercase();
        if exact{sid==key}else{sid.starts_with(&key)||text(&t["sessionName"]).eq_ignore_ascii_case(&key)}
    });
    let t=hits.next().ok_or("Hub에서 관리하는 터미널을 찾지 못했습니다. ccd ls")?;
    if hits.next().is_some(){return Err("일치하는 세션이 여러 개입니다. t:ID를 지정하세요.".into())}
    if !number(text(&t["id"]))||!t["startedAt"].as_u64().is_some_and(|n|n>0){
        return Err("터미널 시작 시각과 ID를 확인하세요.".into())
    }
    Ok(t)
}


use super::*;
fn redact(h:&Hub,s:&str,n:usize)->String{
    let s=crate::redaction::clean(s,&h.auth.token);
    let key=regex::Regex::new(r"(?i)\b(?:otp|pin|password|passcode|비밀번호|인증번호|인증코드)\s*[:=]?\s*[^\s,;]+").unwrap();
    clean(&key.replace_all(&s,"[비공개]"),n)
}
fn lines(h:&Hub,v:&V)->Vec<String>{
    let input=if v.is_array(){rows(v)}else{std::slice::from_ref(v)};
    input.iter().filter_map(V::as_str).flat_map(str::lines).map(|s|redact(h,s,2000))
        .filter(|s|!s.is_empty()).take(50).collect()
}
pub(super) fn parse(h:&Hub,b:&V)->Result<V>{
    let remaining=lines(h,b.get("remaining").or_else(||b.get("todo")).or_else(||b.get("tasks")).unwrap_or(&b["text"]));
    let done=lines(h,b.get("done").unwrap_or(&b["completed"]));
    let routines=lines(h,&b["routines"]);
    let notes=redact(h,text(b.get("notes").unwrap_or(&b["instructions"])),6000);
    if remaining.is_empty()&&notes.is_empty(){return Err(INVALID)}
    let mut title=redact(h,text(&b["title"]),80);
    if title.is_empty(){title=clean(remaining.first().map_or(&notes,String::as_str),60)}
    let device=text(&b["device"]);
    let device=if device.len()<=30&&device.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'_'|b'-')){device}else{""};
    let v=json!({"device":device,"title":title.replace(['\n','\t']," "),"remaining":remaining,"done":done,
        "routines":routines,"notes":notes,"agent":if b["agent"]=="claude"{"claude"}else{"codex"}});
    if render(&v).chars().count()>MAX_BODY-512{return Err(INVALID)}
    Ok(v)
}
pub(super) fn render(v:&V)->String{
    let mut s=format!("# {}\n",text(&v["title"]));
    for (k,label) in [("remaining","남은 작업"),("done","이미 완료한 작업"),("routines","참고 루틴")]{
        if rows(&v[k]).is_empty(){continue}
        s.push_str(&format!("\n## {label}\n"));
        for item in rows(&v[k]){s.push_str(&format!("- {}\n",text(item)))}
    }
    if let Some(m)=v["notes"].as_str().filter(|s|!s.is_empty()){s.push_str(&format!("\n## 메모\n{m}"))}
    s
}

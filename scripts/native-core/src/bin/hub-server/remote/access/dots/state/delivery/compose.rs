use super::*;
use std::collections::HashSet;
static SENT:std::sync::LazyLock<Mutex<HashSet<String>>>=std::sync::LazyLock::new(Default::default);
pub(super) fn mark(k:String){
    if let Ok(mut m)=SENT.lock(){
        if m.len()>=256{m.clear()}
        m.insert(k);
    }
}
pub(super) fn handoff(h:&Hub,b:&V,t:&V,reference:bool)->Result<(String,&'static str,Option<String>)>{
    let key=crate::hex(&Sha256::digest(json!([b["codexHome"],b["dotId"],binding(t)]).to_string()));
    let first=b["includeLog"]==true||!SENT.lock().map_err(|_|IO)?.contains(&key);
    let title=text(&t["title"]).replace(['\r','\n']," ");
    let requested=text(&b["note"]).trim();
    let tid=label(t);
    if reference{return Ok((format!("[Hub 참조 세션] {tid} · {title}\n{requested}"),"reference",None))}
    if !first{return Ok((format!("[{tid}] {requested}"),"followup",None))}
    let screen=query::screen(h,t,60)?;
    let mut meta=json!({"cwd":t["cwd"],"title":title,"screen":screen});
    crate::library::remote::redact(&mut meta,&h.auth.token);
    crate::relay::redact(&mut meta);
    let message=format!("[Agent CLI Hub 세션 연동] {} ({tid})\n작업 경로: {}\n요청 사항: {requested}\n\n--- 최근 세션 내용 (발췌) ---\n{}",
        text(&meta["title"]),text(&meta["cwd"]),text(&meta["screen"]));
    Ok((message,"initial",Some(key)))
}
pub(super) fn list(h:&Hub)->Result<String>{
    let d=db()?;
    let mut out=String::new();
    for t in live(h)?.into_iter().rev().filter(|t|permitted(&d,t)).take(30){
        if out.is_empty(){out.push_str("\n\n[Hub 현재 열린 세션 목록]")}
        let title=text(&t["title"]).replace(['\n','\r']," ");
        out.push_str(&format!("\n- {} | {title} | {}",label(&t),text(&t["agent"])));
    }
    Ok(out)
}

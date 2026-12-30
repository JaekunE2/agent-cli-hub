use super::*;
mod binding;
use std::io::{IsTerminal,Read};
pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    let agent=a.pos(1).to_ascii_lowercase();
    if !matches!(agent.as_str(),"codex"|"claude"|"agy"|"gflow"){return Err("ccd ask <claude|codex|agy|gflow> 질문".into())}
    let mut question=a.words[2..].join(" ").trim().to_owned();
    let input=std::io::stdin();
    if !input.is_terminal(){
        let mut extra=String::new();
        input.take(2_000_001).read_to_string(&mut extra).map_err(|_|"UTF-8 입력을 확인하세요.")?;
        if extra.len()>2_000_000{return Err("입력이 너무 깁니다.".into())}
        if !extra.trim().is_empty(){
            if !question.is_empty(){question.push_str("\n\n")}
            question.push_str(extra.trim());
        }
    }
    if question.is_empty(){return Err("질문을 입력하세요.".into())}
    let sid=a.get("session");
    let term=sid.strip_prefix("t:").filter(|s|!s.is_empty()&&s.bytes().all(|d|d.is_ascii_digit()));
    if sid.starts_with("t:")&&term.is_none(){return Err("세션 번호를 확인하세요.".into())}
    let depth=env::var("HUB_SIDECHAT_DEPTH").map_or(Ok(0u32),|s|s.parse().map_err(|_|"호출 단계를 확인하세요."))?;
    let caller=if !c.term.is_empty()||a.has("ai")||depth>0{"ai"}else{"user"};
    let mut body=json!({"agent":agent,"question":question,"cwd":a.cwd()?,
        "account":a.get("account"),"model":a.get("model"),"effort":a.get("effort"),
        "termId":term.unwrap_or(&c.term),"sessionId":if term.is_some(){""}else{sid},
        "depth":depth,"caller":caller,"stream":false,"allowReadTools":true,"callId":format!("dc-ask-{}",unique()?)});
    if caller=="ai"{binding::confirm(c,&mut body).await?}
    let r=c.post("/api/transcript/sidechat",body).await?;
    output(a,&r,text(&r["reply"]).trim());
    Ok(())
}

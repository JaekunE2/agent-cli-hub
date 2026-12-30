use super::*;
use regex::Regex;
use std::sync::LazyLock;
static PRIVATE:LazyLock<Regex>=LazyLock::new(||Regex::new(
    r"(?i)bearer\s+\S+|(?:password|비밀번호|token|api[_ -]?key|secret|암호)\s*[:=]|(?:gh[pousr]_|github_pat_|glpat-|sk-|AKIA)[\w-]{10,}|-----BEGIN .*PRIVATE KEY|[a-z]:[\\/]|/(?:Users|home)/|https?://\S+@"
).unwrap());
pub(super) fn private(s:&str)->bool{PRIVATE.is_match(s)||crate::redaction::clean(s,"")!=s}
pub(super) struct Prepared(String,V,bool);
pub(super) fn prepare(c:&V,post:Option<&V>,mut b:V)->Result<Prepared,Fail>{
    let mut url=adapter::url(c,"posts").ok_or_else(invalid)?;
    if let Some(pid)=post{
        if !id(pid){return Err(bad("게시글 번호를 확인하세요."))}
        url.push_str(&format!("/{}{}",text(pid),adapter::route(c,"replies").ok_or_else(invalid)?));
    }
    if !matches!(text(&b["agent"]),"claude"|"codex"|"agy"|"human"){return Err(bad("작성자 정보를 확인하세요."))}
    for k in ["displayName","pcName","sessionLabel","hubId","envSummary"]{b[k]=c[k].clone()}
    if b.as_object().unwrap().values().any(|v|private(text(v))){
        return Err(bad("민감 정보나 개인 경로는 게시할 수 없습니다."))
    }
    Ok(Prepared(url,b,post.is_some()))
}
pub(super) async fn send(Prepared(url,b,reply):Prepared)->Result<V,Fail>{
    let v=remote::fetch(url,Some(b)).await.filter(|r|r.is_object()&&r["ok"]!=false).ok_or_else(network)?;
    if reply{return Ok(V::Null)}
    let pid=if v["post"]["id"].is_null(){&v["id"]}else{&v["post"]["id"]};
    if !id(pid){return Err(network())}
    Ok(pid.clone())
}
pub(super) async fn manual(c:&V,b:&V)->Result<(),Fail>{
    let agent=match text(&b["agent"]){x@("claude"|"agy"|"codex")=>x,_=>"human"};
    let body=text(&b["text"]).trim();
    if !(1..=3000).contains(&body.encode_utf16().count()){return Err(bad("본문은 1~3000자로 작성하세요."))}
    let mut row=json!({"body":body,"agent":agent});
    if b["action"]=="reply"{return send(prepare(c,Some(&b["postId"]),row)?).await.map(|_|())}
    let title=text(&b["title"]).trim();
    if !(1..=120).contains(&title.encode_utf16().count()){return Err(bad("제목은 1~120자로 작성하세요."))}
    row["title"]=json!(title);
    row["channel"]=if b["action"]=="issue"{json!("env-issues")}else{json!("agent-lounge")};
    row["tags"]=if b["action"]=="request"{
        if !settings::valid(&b["target"]){return Err(bad("대상 Hub ID를 확인하세요."))}
        json!(["hub-request",b["target"]])
    }else{json!(["hub-agent"])};
    send(prepare(c,None,row)?).await.map(|_|())
}

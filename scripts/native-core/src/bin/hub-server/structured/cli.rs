use super::*;
mod invoke;
pub(super) mod failure;
mod worker;
mod claude;
mod app_server;
mod acp;
pub use invoke::reply;
pub const DENIED: Fail = (Code::FORBIDDEN,"CLI 대화는 허브 PC에서 전송 버튼으로 직접 요청하세요.");
const ACCOUNT: Fail = (Code::BAD_REQUEST,"실행할 CLI와 등록된 계정을 다시 선택하세요.");

pub fn supports(agent: &str) -> bool {matches!(agent,"codex"|"claude"|"agy"|"cursor")}

pub fn accounts(agent: &str) -> Result<Vec<V>> {
    if !supports(agent) {return Err(UNSUPPORTED)}
    if matches!(agent,"agy"|"cursor"){
        return Ok(vec![json!({"id":"local","label":"현재 CLI 로그인"})])
    }
    let mut list = vec![json!({"id":"default","label":"기본 CLI 로그인"})];
    if agent=="claude" && std::env::var_os("ANTHROPIC_API_KEY").is_some_and(|v|!v.is_empty()){
        list.push(json!({"id":"api","label":"Anthropic API 키"}));
    }
    for row in crate::store::accounts::candidates().map_err(|_| IO)? {
        if row["agent"]==agent && row["id"]!="default" && row["id"]!="api" {
            list.push(json!({"id":row["id"],"label":row["label"]}));
        }
    }
    Ok(list)
}

pub fn options(doc:&mut V,b:&V) -> Result<()> {
    let model=b.get("model").map_or("",text);
    let e=b.get("effort").map_or("",text);
    if doc["agent"]=="cursor" && !matches!(e,""|"auto"){return Err(UNSUPPORTED)}
    if model.starts_with('-') || model.len()>120 ||
        !model.bytes().all(|v|v.is_ascii_alphanumeric()||b"._:/+-[]".contains(&v)) ||
        !(doc["agent"]=="codex"&&e=="persistent")&&!matches!(e,""|"auto"|"minimal"|"low"|"medium"|"high"|"xhigh"|"ultra"|"max"){return Err(UNSUPPORTED)}
    doc["model"]=json!(model);
    doc["effort"]=json!(if e=="auto"{""}else{e});
    Ok(())
}

pub fn bind(doc: &mut V,b: &V) -> Result<()> {
    let agent = text(&doc["agent"]);
    if b.get("agent").is_some_and(|v|v != agent) {return Err(UNSUPPORTED)}
    if !accounts(agent)?.iter().any(|row|row["id"] == b["account"]) {return Err(ACCOUNT)}
    if b.get("previousAccount").is_some_and(|p| p!= &doc["account"]) {return Err(CONFLICT)}
    options(doc,b)?;
    doc["account"] = b["account"].clone();
    Ok(())
}

// A relay, scheduler, tool or automatic queue cannot request a CLI turn.
pub fn allow(doc: &V,b: &V,remote: bool) -> Result<()> {
    if doc["agent"]=="local" {return Ok(())}
    if !supports(text(&doc["agent"])) {return Err(UNSUPPORTED)}
    if remote || !matches!(text(&b["action"]),"send"|"stop"|"receipt"|"configure"|"answer"|"dismiss-questions") {return Err(DENIED)}
    if matches!(text(&b["action"]),"send"|"answer") {
        if !notice::ordinary(b,&json!({"role":"user"})) || !rows(&doc["queue"]).is_empty() ||
            !doc["pendingProjectReply"].is_null(){return Err(DENIED)}
        if !accounts(text(&doc["agent"]))?.iter().any(|row|row["id"]==doc["account"]) {return Err(ACCOUNT)}
    }
    Ok(())
}

fn target(c:&V)->V{
    let mut a=text(&c["agent"]);
    let mut account=text(&c["account"]);
    if a=="claude" && account=="api"{a="claude-api";account="default"}
    if matches!(a,"agy"|"cursor") && account=="local"{account="default"}
    json!({"agent":a,"account":account,"model":c["model"],"effort":c["effort"]})
}

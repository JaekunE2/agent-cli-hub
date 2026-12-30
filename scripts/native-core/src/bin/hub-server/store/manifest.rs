use super::*;
mod actions;
mod paths;
mod settings;
mod values;
#[cfg(test)] mod tests;

fn bad(message:&str)->Fail{fail(Code::BAD_REQUEST,message)}
fn val<'a>(field:&'a V,default:&'a str)->&'a str{
    field.as_str().filter(|s|!s.is_empty()).unwrap_or(default).trim()
}
pub(super) fn valid_id(s:&str)->bool{
    (2..=48).contains(&s.len())&&s.as_bytes()[0].is_ascii_alphanumeric()&&
        s.bytes().all(|b|b.is_ascii_lowercase()||b.is_ascii_digit()||matches!(b,b'-'|b'_'))
}
pub(super) fn normalize(raw:&V,cwd:&Path,id:&str)->Result<V,Fail>{
    if !valid_id(text(&raw["id"]))||!valid_id(id){return Err(bad("패키지의 앱 ID가 올바르지 않습니다."))}
    let name=text(&raw["name"]).trim();
    if name.is_empty(){return Err(bad("앱 이름이 필요합니다"))}
    let kind=val(&raw["type"],"report");
    if !matches!(kind,"report"|"url"|"command"){return Err(bad("지원하지 않는 앱 유형입니다."))}
    let url=text(&raw["entryUrl"]).trim();
    if kind=="url"&&!values::http(url){return Err(bad("앱 URL은 HTTP 또는 HTTPS여야 합니다."))}
    let settings=settings::normalize(&raw["settings"])?;
    let actions=actions::normalize(&raw["actions"],&settings)?;
    let outputs=paths::validate(raw,cwd)?;
    let now=chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis,true);
    let mut app=json!({
        "id":id,"name":name,"version":text(&raw["version"]).trim().chars().take(40).collect::<String>(),
        "description":text(&raw["description"]).trim(),"usage":text(&raw["usage"]).trim(),
        "purpose":text(&raw["purpose"]).trim(),"type":kind,"cwd":cwd,"entryUrl":url,
        "env":{},"secretRefs":[],"actions":actions,"outputs":outputs,"settings":settings,
        "session":{"autoMatchCwd":false,"preferredAgent":"claude","pinnedSessionId":"",
            "autoPinArtifacts":false,"notifyOnComplete":false},
        "schedule":{"enabled":false},"hubPlugin":text(&raw["hubPlugin"]).trim(),
        "createdAt":now,"updatedAt":now
    });
    let health=text(&raw["healthPath"]).trim();
    if !health.is_empty(){app["healthPath"]=json!(health)}
    Ok(app)
}

pub(super) fn accept(app:&V,input:&V)->Result<V,Fail>{
    values::collect(app,input,false)
}
pub(super) fn draft(app:&V)->Result<V,Fail>{
    values::collect(app,&V::Null,true)
}

use super::*;
fn endpoint(s:&str)->Option<Url>{
    if s.len()>2048||s.contains('\\')||s.chars().any(char::is_control){return None}
    let u=Url::parse(s).ok()?;
    (u.host().is_some()&&u.username().is_empty()&&u.password().is_none()&&u.query().is_none()&&u.fragment().is_none()).then_some(u)
}
pub(super) fn local(a:&V)->Option<Url>{
    let u=endpoint(text(&a["url"]))?;
    (u.scheme()=="http"&&matches!(u.host_str(),Some("127.0.0.1"|"localhost"))&&
        u.port().is_some_and(public_port)).then_some(u)
}
fn public_port(port:u16)->bool{
    port>=1024&&!matches!(port,5678|5858|7777..=7779|9222..=9229)&&
        ["CCD_PORT","CCD_PTY_PORT"].iter().all(|k|std::env::var(k).ok()
            .and_then(|v|v.parse::<u16>().ok())!=Some(port))
}
pub(super) fn remote(a:&V)->Option<String>{
    local(a)?;
    let u=endpoint(text(&a["remoteUrl"]))?;
    (u.scheme()=="https"&&u.port().is_none()&&u.domain().is_some_and(|s|
        s.contains('.')&&!s.ends_with('.')&&!s.ends_with(".localhost")&&!s.ends_with(".local")&&
        !s.ends_with(".internal"))).then(||u.to_string())
}
pub(super) fn valid(a:&V)->bool{
    let id=text(&a["id"]);
    !id.is_empty()&&id.len()<=80&&id.bytes().all(|c|c.is_ascii_alphanumeric()||matches!(c,b'-'|b'_'))&&
        local(a).is_some()&&a["enabled"]!=false
}
pub(super) fn describe(a:&V)->V{
    json!({"id":a["id"],"label":clean(&a["label"],120),"icon":clean(&a["icon"],16),
        "sub":clean(&a["sub"],180),"storeApp":a["storeApp"]==true})
}

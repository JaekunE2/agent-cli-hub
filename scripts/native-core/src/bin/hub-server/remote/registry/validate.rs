use super::*;
pub(crate) fn target(s:&str)->bool{
    if s.is_empty()||s.len()>320||s.contains(char::is_whitespace)||s.starts_with('-'){return false}
    let host=if let Some((user,host))=s.split_once('@'){
        if user.is_empty()||user.len()>64||!user.bytes().all(|c|c.is_ascii_alphanumeric()||b"._-".contains(&c)){return false}
        host
    }else{s};
    if host.starts_with('[')&&host.ends_with(']'){
        return host[1..host.len()-1].parse::<std::net::Ipv6Addr>().is_ok()
    }
    !host.is_empty()&&!host.starts_with(['-','.'])&&host.len()<256&&!host.contains("..")&&
        host.bytes().all(|c|c.is_ascii_alphanumeric()||b".-_".contains(&c))
}
fn field(value:&str)->bool{
    value.len()<=1024&&!value.contains(char::is_control)
}
pub(crate) fn dir(value:&str)->bool{
    field(value)&&!value.starts_with('-')&&!value.contains('\\')&&!value.split('/').any(|s|s=="..")
}
pub(crate) fn server(v:&V)->Result<()>{
    let k=text(&v["key"]);
    let p=Path::new(k);
    if !target(text(&v["ssh"]))||!id(text(&v["id"]))||
        v.get("port").is_some_and(|n|!n.is_null()&&!n.as_u64().is_some_and(|n|(1..=65535).contains(&n)))||
        !k.is_empty()&&(!field(k)||!p.is_absolute()||k.starts_with("\\\\")||k.starts_with("//")||k.contains('"'))||
        !dir(text(&v["workdir"]))||!dir(text(&v["remoteDir"]))||
        !field(text(&v["name"]))||!field(text(&v["python"]))||
        rows(&v["remotePaths"]).iter().any(|s|!s.as_str().is_some_and(dir)){return Err(BAD)}
    let extra=text(&v["remoteExtraPath"]);
    if !extra.is_empty()&&(!field(extra)||!extra.split(':').all(|p|(p.starts_with('/')||p.starts_with("~/")||p.starts_with("$HOME/"))&&dir(p))){return Err(BAD)}
    Ok(())
}

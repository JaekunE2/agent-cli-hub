use super::*;
// Match legacy PWA addresses for the local settings view only. Never turn a pin into authorization.
fn approved(active:Option<String>,pins:&V)->Vec<String>{
    let mut out=vec![];
    for s in active.as_deref().into_iter().chain(rows(pins).iter().filter_map(V::as_str)){
        if out.len()>=20{break}
        if s.len()>280||!s.starts_with("https://"){continue}
        let Ok(u)=reqwest::Url::parse(s)else{continue};
        let Some(host)=u.host_str()else{continue};
        if u.origin().ascii_serialization()!=s||u.port()==Some(0)||
            !host.ends_with(".ts.net")||host.len()>253||
            host.split('.').any(|p|p.is_empty()||p.len()>63||p.starts_with('-')||p.ends_with('-')||
                !p.bytes().all(|x|x.is_ascii_lowercase()||x.is_ascii_digit()||x==b'-')){continue}
        if !out.iter().any(|v|v==s){out.push(s.to_owned())}
    }
    out
}
pub(super) fn pinned(active:&str)->bool{
    let pins=File::open("data/relay-frame-origins.json").and_then(|f|f.read()).ok().flatten().unwrap_or_default();
    approved(None,&pins).iter().any(|s|s==active)
}
pub(super) fn private(dns:&str,port:u16)->Result<String>{
    let raw=if port==443{format!("https://{dns}")}else{format!("https://{dns}:{port}")};
    approved(Some(raw),&V::Null).pop().ok_or(BAD)
}
#[cfg(test)]#[test]
fn allow_only_canonical_private_frames(){
    let active="https://host.office.ts.net:8443";
    let pins=json!([active,"https://old.ts.net","http://old.ts.net","https://alien.invalid",
        "https://old.ts.net/route","https://old.ts.net;foo","https://user@old.ts.net","https://*.ts.net",
        "https://old.ts.net:443","https://old.ts.net:0","https://old.ts.net/?next=outside","https://-host.ts.net"]);
    assert_eq!(approved(Some(active.into()),&pins),vec![active,"https://old.ts.net"]);
    assert!(approved(None,&json!({})).is_empty());
}

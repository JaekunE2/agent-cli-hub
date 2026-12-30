use super::*;
use std::net::Ipv4Addr;
fn public(ip:Ipv4Addr)->bool{
    let [a,b,c,_]=ip.octets();
    !(ip.is_private()||ip.is_loopback()||ip.is_link_local()||ip.is_documentation()||
        a==0||a>=224||a==100&&(64..=127).contains(&b)||
        a==192&&matches!((b,c),(0,0)|(88,99))||a==198&&matches!(b,18|19))
}
pub(super) async fn fetch(s:&str)->Option<Value>{
    let mut url=reqwest::Url::parse(s).ok()?;
    for _ in 0..5{
        let name=url.domain()?;
        let host=name.trim_end_matches('.');
        if url.scheme()!="https"||url.port().is_some()||!url.username().is_empty()||
            url.password().is_some()||url.as_str().len()>2048||!host.contains('.')||
            matches!(host.rsplit('.').next()?, "local"|"localhost"|"lan"|"home"|"internal"){return None}
        let addrs:Vec<_>=tokio::net::lookup_host((format!("{host}."),443)).await.ok()?
            .filter(|a|a.is_ipv4()).collect();
        if addrs.is_empty()||addrs.iter().any(|a|matches!(a.ip(),std::net::IpAddr::V4(ip) if !public(ip))){return None}
        let http=reqwest::Client::builder().no_proxy().redirect(reqwest::redirect::Policy::none())
            .resolve(name,addrs[0]).build().ok()?;
        let mut r=http.get(url.clone()).header("accept","text/html,text/plain").header("accept-encoding","identity")
            .send().await.ok()?;
        if matches!(r.status().as_u16(),301|302|303|307|308){
            url=url.join(r.headers().get("location")?.to_str().ok()?).ok()?;
            continue
        }
        let mime=r.headers().get("content-type")?.to_str().ok()?.split(';').next()?.trim().to_ascii_lowercase();
        if r.status()!=StatusCode::OK||!matches!(mime.as_str(),"text/html"|"text/plain"){return None}
        let mut data=vec![];
        while let Some(chunk)=r.chunk().await.ok()?{
            if data.len()+chunk.len()>3<<20{return None}
            data.extend_from_slice(&chunk);
        }
        url.set_fragment(None);url.set_query(None);
        return Some(json!({"type":mime,"body":String::from_utf8(data).ok()?,"url":url.as_str()}))
    }
    None
}

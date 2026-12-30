use super::*;
pub(in crate::git_review) fn link(url:&str,paired:bool)->Option<V>{
    if url.is_empty()||url.chars().any(char::is_control){return None}
    if Path::new(url).is_absolute(){
        if paired{return None}
        directory(url).ok()?;
        return Some(V::Null)
    }
    let parsed=if url.starts_with("git@"){
        let (host,path)=url.split_once(':')?;
        reqwest::Url::parse(&format!("ssh://{host}/{path}")).ok()?
    }else{reqwest::Url::parse(url).ok()?};
    if !matches!(parsed.scheme(),"https"|"ssh"){return None}
    let host=parsed.host_str()?;
    let route=parsed.path().trim_matches('/').trim_end_matches(".git");
    if paired&&!matches!(host,"gitlab.com"|"github.com"){return Some(V::Null)}
    if route.split('/').count()<2||!route.bytes().all(|v|v.is_ascii_alphanumeric()||b"/_-.".contains(&v)){return Some(V::Null)}
    if host!="github.com"&&!host.contains("gitlab"){return Some(V::Null)}
    Some(json!({"lab":host.contains("gitlab"),"base":format!("https://{host}/{route}")}))
}

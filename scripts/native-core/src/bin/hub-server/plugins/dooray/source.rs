use super::*;
const MAX:usize=4*1024*1024;
const CONFIG:Failure=(Code::BAD_REQUEST,"두레이 설정에서 승인한 일정 JSON 파일(calendarFile) 또는 같은 사이트의 일정 주소(feed)를 지정하세요.");
const FAILED:Failure=(Code::BAD_GATEWAY,"두레이의 일정 내보내기 데이터와 연결을 확인하세요.");
pub(super) fn url(raw:&str)->Result<reqwest::Url>{
    let u=reqwest::Url::parse(raw).map_err(|_|CONFIG)?;
    if u.scheme()!="https"||u.port().is_some()||u.query().is_some()||u.fragment().is_some()||
        !u.username().is_empty()||u.password().is_some()||!u.host_str().is_some_and(|h|h.ends_with(".dooray.com")){
        return Err(CONFIG)
    }
    Ok(u)
}
pub(super) async fn load(c:&'static V)->Result<V>{
    let raw=if let Some(path)=c["calendarFile"].as_str(){
        task(move||{
            let p=crate::library::files::absolute(path).map_err(|_|CONFIG)?;
            if !p.extension().is_some_and(|x|x.eq_ignore_ascii_case("json"))||
                !crate::library::files::directory(p.parent().ok_or(CONFIG)?).unwrap_or(false){return Err(CONFIG)}
            crate::library::files::read(&p,MAX).map_err(|_|FAILED)?.ok_or(FAILED)
        }).await?
    }else{
        let feed=url(text(&c["feed"]))?;
        if url(text(&c["base"]))?.origin()!=feed.origin(){return Err(CONFIG)}
        let mut r=crate::relay::http_client().ok_or(FAILED)?.get(feed).header("accept","application/json")
            .send().await.map_err(|_|FAILED)?;
        if r.status()!=Code::OK{return Err(FAILED)}
        let mut bytes=vec![];
        while let Some(chunk)=r.chunk().await.map_err(|_|FAILED)?{
            if bytes.len()+chunk.len()>MAX{return Err(FAILED)}
            bytes.extend_from_slice(&chunk)
        }
        bytes
    };
    task(move||{
        let data:V=serde_json::from_slice(raw.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&raw)).map_err(|_|FAILED)?;
        parse::events(c,&data)
    }).await
}

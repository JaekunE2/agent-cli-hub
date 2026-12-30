use super::*;
mod github;
mod gitlab;
pub(super) fn unavailable(reason:&str)->V{json!({"state":"unavailable","reason":reason,"checks":[]})}
pub(super) async fn read(s:&Site)->Fetch<V>{
    if s.lab{
        let Some(r)=lookup::open(s).await? else{return Ok(unavailable("현재 브랜치에 열린 MR이 없습니다."))};
        gitlab::read(s,r).await
    }else{github::read(s).await}
}
fn aggregate(list:&[V])->&'static str{
    if list.is_empty(){return "no-checks"}
    ["failed","pending","uncertain","passed"].into_iter()
        .find(|state|list.iter().any(|v|v["status"]==*state)).unwrap_or("uncertain")
}

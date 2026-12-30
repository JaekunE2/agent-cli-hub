use super::{Hub,Value};
use axum::{extract::Query,http::{Uri,StatusCode},Json};
type Reply=(StatusCode,Json<Value>);

fn id(s:&str)->bool{
    !s.is_empty()&&s.len()<=128&&s.bytes().all(|c|c.is_ascii_alphanumeric()||b"_-.".contains(&c))&&s!="."&&s!=".."
}
pub(super) async fn read(h:Hub,uri:&Uri)->Result<Reply,u16>{
    let parts=uri.path().strip_prefix("/api/").ok_or(403u16)?.split('/').collect::<Vec<_>>();
    Ok(match parts.as_slice(){
        ["chbook","config"]=>super::board::paired().await,
        ["apps"]=>crate::store::apps::relay(None).await,
        ["apps",key] if id(key)=>crate::store::apps::relay(Some(key)).await,
        ["work-summary"]=>crate::schedule_read::summary::read(false).await,
        ["schedules"]=>crate::schedule_read::read(None,None,false).await,
        ["schedules",key] if id(key)=>crate::schedule_read::read(Some(key.to_string()),None,false).await,
        ["schedules",key,"runs"] if id(key)=>{
            let Query(q)=Query::try_from_uri(uri).map_err(|_|400u16)?;
            crate::schedule_read::read(Some(key.to_string()),Some(q),false).await
        }
        ["system","update"]|["converter-kit"]|["gpu"]|["dots","status"]|["calendar"]|["delegation","state"|"config"]|["agy","quota"|"benefits"]=>crate::dashboard::home::get_uri(h,uri,true).await,
        ["usage"]=> (StatusCode::OK,crate::dashboard::relay(h).await),
        ["session-groups","metrics"]=>crate::sessions::metrics::read(h,false).await,
        _=>return Err(403)
    })
}

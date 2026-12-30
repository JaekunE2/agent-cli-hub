use super::*;
use crate::store::{summary as apps,artifacts::summary as pins};
mod projects;
mod runs;
pub async fn get(headers:HeaderMap)->Reply{read(crate::sessions::local(&headers)).await}
pub(crate) async fn read(local:bool)->Reply{
    let busy=|| (StatusCode::SERVICE_UNAVAILABLE,Json(json!({"error":"작업 내역을 읽을 수 없습니다. 잠시 후 다시 시도하세요."})));
    let Ok(permit)=LIMIT.try_acquire()else{return busy()};
    tokio::task::spawn_blocking(move||{
        let _permit=permit;
        let data=load()?;
        let now=crate::usage::millis() as i64;
        Some((StatusCode::OK,Json(build(&data,local,now))))
    }).await.ok().flatten().unwrap_or_else(busy)
}
pub(crate) fn rows(v:&V)->&[V]{v.as_array().map_or(&[],Vec::as_slice)}
pub(crate) fn stamp(v:&V)->Option<i64>{
    v.as_i64().or_else(||{
        let s=v.as_str()?;
        s.parse().ok().or_else(||chrono::DateTime::parse_from_rfc3339(s).ok().map(|a|a.timestamp_millis()))
    })
}
fn build(data:&V,local:bool,now:i64)->V{
    let mut list=Vec::new();
    let range=(now-31*86400000)..=now;
    let mut add=|mut row:V|{
        if let Some(at)=stamp(&row["at"]).filter(|n|range.contains(n)){
            row["at"]=at.into();
            list.push(row)
        }
    };
    runs::add(data,local,&mut add);
    let mut paths=HashMap::new();
    let mut suggestions=vec![];
    if local{
        suggestions=apps::add(data,&range,&mut add);
        projects::add(&mut add);
        paths=pins::collect(&mut add);
    }
    list.sort_by_key(|r|std::cmp::Reverse(r["at"].as_i64()));
    let limited=list.len()>500;
    list.truncate(500);
    if local{
        pins::inspect(&mut list,&paths);
        runs::attach(data,&mut list);
    }
    json!({"rows":list,"limited":limited,"local":local,"suggestions":suggestions})
}
#[cfg(test)] mod tests;


use super::*;
use tokio::sync::Semaphore;

const APK_TYPE:&str="application/vnd.android.package-archive";
static DOWNLOAD:Semaphore=Semaphore::const_new(1);

pub(super) async fn read(mut r:reqwest::Response,route:&str,home:bool)->Result<Response>{
    let apk=route==APK;
    let _slot=if apk{Some(DOWNLOAD.try_acquire().map_err(|_|CONFLICT)?)}else{None};
    let media=r.headers().get("content-type").and_then(|s|s.to_str().ok())
        .and_then(|s|s.split(';').next()).ok_or(FAILED)?;
    let retry=route==BRIEF&&r.status()==Code::SERVICE_UNAVAILABLE&&!r.headers().contains_key("retry-after");
    if r.status()!=Code::OK&&!retry{return Err(FAILED)}
    if apk{
        if !matches!(media,APK_TYPE|"application/octet-stream"){return Err(FAILED)}
    }else if media!="application/json"{return Err(FAILED)}
    let limit=if apk{128*1024*1024}else if route==BRIEF{64*1024}else{256*1024};
    if r.content_length().is_some_and(|n|n>limit as u64){return Err(FAILED)}
    let mut data=Vec::new();
    while let Some(chunk)=r.chunk().await.map_err(|_|FAILED)?{
        if data.len()+chunk.len()>limit{return Err(FAILED)}
        data.extend_from_slice(&chunk);
    }
    let safe=[("cache-control","private, no-store"),("x-content-type-options","nosniff")];
    if apk{
        if !data.starts_with(b"PK\x03\x04")||!data[data.len().saturating_sub(65557)..]
            .windows(4).any(|w|w==b"PK\x05\x06"){return Err(FAILED)}
        let headers=[("content-type",APK_TYPE),("content-disposition","attachment; filename=\"signal-hud-android.apk\"")];
        return Ok((safe,headers,data).into_response())
    }
    let v:V=serde_json::from_slice(&data).map_err(|_|FAILED)?;
    if retry{
        if !v.as_object().is_some_and(|o|o.len()==1)||text(&v["error"]).trim().is_empty(){return Err(FAILED)}
        return Ok((Code::SERVICE_UNAVAILABLE,safe,Json(json!({"error":FAILED.1}))).into_response())
    }
    let out=if route==CHANNEL{channel::output(&v,home)?}else{
        if v["version"]!=1||!v["counts"].is_object()||!v["items"].is_object(){return Err(FAILED)}
        v
    };
    Ok((safe,Json(out)).into_response())
}

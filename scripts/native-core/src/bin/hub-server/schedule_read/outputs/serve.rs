use super::*;
mod stream;
use axum::http::header::*;
fn range(raw:&str,len:usize)->Option<(usize,usize)>{
    let (a,b)=raw.strip_prefix("bytes=")?.split_once('-')?;
    let last=len.checked_sub(1)?;
    if a.is_empty(){
        let size=b.parse::<usize>().ok()?;
        return (size>0).then_some((len.saturating_sub(size),last))
    }
    let start=a.parse::<usize>().ok()?;
    let end=if b.is_empty(){last}else{b.parse::<usize>().ok()?.min(last)};
    (start<=end).then_some((start,end))
}
pub fn send(data:archive::Output,ext:&str,h:&HeaderMap,download:bool)->Response{
    let mime=match ext{
        "html"|"htm"=>"text/html; charset=utf-8","json"=>"application/json",
        "txt"|"md"|"csv"=>"text/plain; charset=utf-8","pdf"=>"application/pdf",
        "png"=>"image/png","jpg"|"jpeg"=>"image/jpeg","webp"=>"image/webp","gif"=>"image/gif",
        "svg"=>"image/svg+xml","mp4"=>"video/mp4","webm"=>"video/webm","mp3"=>"audio/mpeg",
        _=>"application/octet-stream"
    };
    let mode=if download||mime=="application/octet-stream"{"attachment"}else{"inline"};
    let len=stream::len(&data);
    let (mut start,mut size)=(0,len);
    let mut status=StatusCode::OK;
    let mut headers=HeaderMap::new();
    if let Some(raw)=h.get(RANGE){
        let Some((a,b))=raw.to_str().ok().and_then(|v|range(v,len))else{
            return (StatusCode::RANGE_NOT_SATISFIABLE,[(CONTENT_RANGE,format!("bytes */{len}"))]).into_response()
        };
        status=StatusCode::PARTIAL_CONTENT;
        headers.insert(CONTENT_RANGE,format!("bytes {a}-{b}/{len}").parse().unwrap());
        start=a;size=b-a+1;
    }
    headers.insert(CONTENT_TYPE,mime.parse().unwrap());
    headers.insert(CONTENT_DISPOSITION,format!("{mode}; filename=\"result.{ext}\"").parse().unwrap());
    headers.insert(CACHE_CONTROL,"no-store".parse().unwrap());
    headers.insert(ACCEPT_RANGES,"bytes".parse().unwrap());
    headers.insert(REFERRER_POLICY,"no-referrer".parse().unwrap());
    headers.insert(X_CONTENT_TYPE_OPTIONS,"nosniff".parse().unwrap());
    headers.insert(CONTENT_SECURITY_POLICY,"sandbox allow-scripts".parse().unwrap());
    headers.insert(CONTENT_LENGTH,size.into());
    (status,headers,stream::body(data,start,size)).into_response()
}

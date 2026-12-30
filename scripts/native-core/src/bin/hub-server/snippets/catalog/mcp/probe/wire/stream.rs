use super::*;
pub async fn read(response:reqwest::Response)->Option<V>{for_id(response,1).await}
pub(super) async fn for_id(mut response:reqwest::Response,id:u32)->Option<V>{
    let sse=response.headers().get("content-type").and_then(|s|s.to_str().ok())
        .is_some_and(|s|s.starts_with("text/event-stream"));
    let mut bytes=vec![];
    let mut size=0usize;
    while let Some(chunk)=response.chunk().await.ok()?{
        size+=chunk.len();
        if size>65536{return None}
        if !sse{bytes.extend_from_slice(&chunk);continue}
        for &b in &chunk{
            if b==b'\r'{continue}
            bytes.push(b);
            if bytes.ends_with(b"\n\n"){
                let data=std::str::from_utf8(&bytes).ok()?.lines()
                    .filter_map(|line|line.strip_prefix("data:")).collect::<Vec<_>>().join("\n");
                if !data.is_empty(){
                    let msg:V=serde_json::from_str(&data).ok()?;
                    if msg["id"]==id{return Some(msg)}
                }
                bytes.clear()
            }
        }
    }
    if sse{None}else{serde_json::from_slice(&bytes).ok()}
}

use super::*;
mod tools;
mod filter;
mod parse;
#[derive(Default)]
pub struct Output {
    pub text:String,
    pub calls:Vec<V>,
    finished:bool,
    done:bool,
    pub usage:Option<(u64,u64)>,
    separate:bool,
    filter:filter::Filter,
}
#[allow(dead_code)]
pub async fn read(response:reqwest::Response,job:&Job,separate:bool)->Result<Output>{
    read_with_timeout(response,job,separate,None).await
}
pub async fn read_with_timeout(mut response:reqwest::Response,job:&Job,separate:bool,idle_timeout:Option<Duration>)->Result<Output>{
    let mut result=Output{separate,..Output::default()};
    let mut buf=vec![];
    let mut size=0usize;
    let json=response.headers().get("content-type").and_then(|h|h.to_str().ok())
        .is_some_and(|s|s.starts_with("application/json"));
    let mut scanned=0usize;
    let mut trailer=None;
    loop{
        // Some compatible servers send usage in one trailing SSE frame.
        let next=if result.finished{
            let started=trailer.get_or_insert_with(std::time::Instant::now);
            let left=Duration::from_millis(180).saturating_sub(started.elapsed());
            if left.is_zero(){break}
            match tokio::time::timeout(left,response.chunk()).await{
                Ok(Ok(chunk))=>Ok(chunk),
                _=>break,
            }
        }else{match idle_timeout{
            Some(dur)=>tokio::time::timeout(dur,response.chunk()).await
                .map_err(|_|(Code::GATEWAY_TIMEOUT,"모델 응답 스트림이 일정 시간 동안 중단됐습니다."))?,
            None=>response.chunk().await,
        }};
        let Some(chunk)=next.map_err(wire::network)? else{break};
        size+=chunk.len();
        if size>4*1024*1024{return Err(FORMAT)}
        buf.extend_from_slice(&chunk);
        if json{continue}
        let mut from=0;
        for i in scanned..buf.len(){
            if matches!(buf[i],b'\r'|b'\n'){
                result.line(&buf[from..i],job)?;
                if result.done{return result.complete()}
                from=i+1;
            }
        }
        if from>0{buf.drain(..from);}
        scanned=buf.len();
    }
    if json{result.accept(serde_json::from_slice(&buf).map_err(|_|FORMAT)?,job,true)?}
    else if !buf.is_empty()&&!result.finished{result.line(&buf,job)?}
    result.complete()
}

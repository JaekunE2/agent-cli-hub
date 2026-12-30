use super::*;
mod tools;
mod filter;
mod parse;
#[derive(Default)]
pub struct Output {
    pub text:String,
    pub calls:Vec<V>,
    finished:bool,
    separate:bool,
    filter:filter::Filter,
}
pub async fn read(mut response:reqwest::Response,job:&Job,separate:bool)->Result<Output>{
    let mut result=Output{separate,..Output::default()};
    let mut buf=vec![];
    let mut size=0usize;
    let json=response.headers().get("content-type").and_then(|h|h.to_str().ok())
        .is_some_and(|s|s.starts_with("application/json"));
    let mut scanned=0usize;
    while let Some(chunk)=response.chunk().await.map_err(wire::network)?{
        size+=chunk.len();
        if size>4*1024*1024{return Err(FORMAT)}
        buf.extend_from_slice(&chunk);
        if json{continue}
        let mut from=0;
        for i in scanned..buf.len(){
            if matches!(buf[i],b'\r'|b'\n'){
                result.line(&buf[from..i],job)?;
                if result.finished{return result.complete()}
                from=i+1;
            }
        }
        if from>0{buf.drain(..from);}
        scanned=buf.len();
    }
    if json{result.accept(serde_json::from_slice(&buf).map_err(|_|FORMAT)?,job,true)?}
    else if !buf.is_empty(){result.line(&buf,job)?}
    result.complete()
}

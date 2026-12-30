use super::*;
use std::io::Read;
pub(super) struct Log(Arc<Mutex<Vec<u8>>>);
fn address(log:&str)->Option<String>{
    if !log.contains("Registered tunnel connection"){return None}
    log.split_ascii_whitespace().find(|s|{
        let Some(host)=s.strip_prefix("https://").and_then(|s|s.strip_suffix(".trycloudflare.com"))else{return false};
        !host.is_empty()&&host.len()<=63&&!host.starts_with('-')&&!host.ends_with('-')&&
            host.bytes().all(|b|b.is_ascii_lowercase()||b.is_ascii_digit()||b==b'-')
    }).map(str::to_owned)
}
impl Log{
    pub(super) fn limited(&self)->bool{
        let s=String::from_utf8_lossy(&self.0.lock().unwrap()).to_ascii_lowercase();
        ["http 429","status 429","too many requests"].iter().any(|p|s.contains(p))
    }
    pub(super) fn url(&self)->Option<String>{address(&String::from_utf8_lossy(&self.0.lock().unwrap()))}
}
pub(super) fn reader(mut pipe:std::process::ChildStderr)->Log{
    let buffer=Arc::new(Mutex::new(Vec::new()));
    let saved=buffer.clone();
    std::thread::spawn(move||{
        let mut buf=[0;2048];
        while let Ok(n)=pipe.read(&mut buf){
            if n==0{return}
            let mut v=saved.lock().unwrap();
            v.extend_from_slice(&buf[..n]);
            let remove=v.len().saturating_sub(8192);
            v.drain(..remove);
        }
    });
    Log(buffer)
}
#[cfg(test)]
#[test]
fn strict_host_and_registration(){
    let valid="https://agent-cli-hub-42.trycloudflare.com";
    assert_eq!(address(valid),None);
    for bad in ["https://a.trycloudflare.com.evil","https://u@a.trycloudflare.com","https://a.b.trycloudflare.com"]{
        assert_eq!(address(&format!("{bad} Registered tunnel connection")),None)
    }
    assert_eq!(address(&format!("| {valid} | Registered tunnel connection")).as_deref(),Some(valid))
}

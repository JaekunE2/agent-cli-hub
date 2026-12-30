use super::*;
fn client()->Option<&'static reqwest::Client>{
    static CLIENT:OnceLock<reqwest::Client>=OnceLock::new();
    if CLIENT.get().is_none(){
        let http=reqwest::Client::builder().redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(8)).https_only(true).build().ok()?;
        let _=CLIENT.set(http);
    }
    CLIENT.get()
}
pub(super) async fn post(s:&'static Service,sub:&V,event:&V,topic:&str)->u16{
    let Some(http)=client()else{return 0};
    let Ok(url)=reqwest::Url::parse(text(&sub["endpoint"]))else{return 0};
    let aud=url.origin().ascii_serialization();
    let d=sub.clone();
    let v=event.clone();
    let Ok(Some((auth,data)))=tokio::task::spawn_blocking(move||{
        Some((s.signer.authorization(&aud),wire::encrypt(&d,&v)?))
    }).await else{return 0};
    if !s.contains(sub){return 410}
    let result=http.post(url).header("Authorization",auth)
        .header("Content-Encoding","aes128gcm").header("Content-Type","application/octet-stream")
        .header("TTL","300").header("Urgency","high").header("Topic",topic)
        .body(data).send().await;
    let status=result.map(|r|r.status().as_u16()).unwrap_or(0);
    if matches!(status,404|410){
        let old=sub.clone();
        let _=tokio::task::spawn_blocking(move||{
            if let Ok(mut data)=s.data.lock(){
                if data.devices.contains(&old){let _=data.change(&old,false);}
            }
        }).await;
    }
    status
}

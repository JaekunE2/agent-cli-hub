use super::*;
pub async fn read(h:&Hub,row:&V)->Option<V>{
    let target=&row["targetSnapshot"];
    let body=if row["nativeFolder"]==true{json!({"observeRun":row["id"]})}else{
        json!({"sessions":[target["sessionId"]],"observeTerm":target["termId"]})
    };
    let response=h.host.client.post(format!("http://127.0.0.1:{}/schedule-sources",h.host.port))
        .header("x-token",&h.auth.token).json(&body).send().await.ok()?;
    // A running PTY host survives a server update. Older versions lack receipt selection.
    if response.status().as_u16()==404{return h.host.info(&h.auth.token).await.ok()}
    let info=response.error_for_status().ok()?.json::<V>().await.ok()?;
    if info["pid"]!=h.host.pid||info["runtime"]!="rust"{return None}
    if info.get("observed").is_none(){return h.host.info(&h.auth.token).await.ok()}
    if info["observed"]!=true||!info["terms"].is_array(){return None}
    Some(info)
}

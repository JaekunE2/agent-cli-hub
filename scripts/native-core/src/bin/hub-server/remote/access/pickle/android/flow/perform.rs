use super::*;
pub(super) async fn action(c:&Bridge,op:&str,b:&V)->Result<()>{
    match op{
        "wait"=>tokio::time::sleep(Duration::from_millis(b["ms"].as_u64().ok_or(INVALID)?)).await,
        "ui"=>{c.ui().await?;}
        "web"=>{c.observe("web").await?;}
        "web_click"=>{
            let o=c.observe("web").await?;
            c.apply("tap",b,Some(&o)).await?;
        }
        "wait_ui"=>{
            let wanted=text(&b["text"]);
            if wanted.is_empty(){return Err(INVALID)}
            for _ in 0..12{
                let screen=c.ui().await?;
                if rows(&screen["elements"]).iter().any(|e|text(&e["text"]).contains(wanted)){return Ok(())}
                tokio::time::sleep(Duration::from_secs(1)).await;
            }
            return Err((Code::REQUEST_TIMEOUT,"요청한 표시를 찾지 못했습니다."))
        }
        _=>{writes::action(c,op,b).await?;}
    }
    Ok(())
}

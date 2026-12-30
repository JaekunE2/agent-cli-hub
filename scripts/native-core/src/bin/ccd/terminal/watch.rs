use super::*;
use std::time::Instant;
pub(crate) async fn ready(c:&Client,t:&V)->Result<()>{
    for i in 0..40{
        tokio::time::sleep(Duration::from_millis(500)).await;
        let v=screen::get(c,t,40).await?;
        if !v["exited"].is_null(){return Err("실행한 터미널이 종료되었습니다.".into())}
        if screen::blocked(&v){
            println!("READY-BLOCKED · 직접 확인이 필요합니다. ccd read t:{}",text(&t["id"]));
            return Ok(())
        }
        if i>2&&screen::lines(&v,10).iter().any(|s|s.trim_start().starts_with(['›','❯'])||
            s.trim()==">"||s.contains("for shortcuts")||s.contains("⏎ send")){
            println!("READY · 입력 가능");
            return Ok(())
        }
    }
    println!("시작 상태 확인 필요 · ccd read t:{}",text(&t["id"]));
    Ok(())
}
pub(super) async fn wait(c:&Client,a:&Args,t:&V)->Result<()>{
    let start=Instant::now();
    let timeout=if a.has("timeout"){a.number("timeout")?}else{900};
    let n=a.limit(40)?;
    let mut busy=t["status"]=="busy";
    loop{
        let v=screen::get(c,t,n).await?;
        if !v["exited"].is_null(){return Err("기다리던 터미널이 종료되었습니다.".into())}
        let queue=text(&v["queuedChatState"]);
        if matches!(queue,"not-sent"|"uncertain"){return Err("재전송하기 전에 대기열을 확인하세요.".into())}
        if v["needsInput"]==true||!text(&v["startupBlock"]).is_empty(){return Err("터미널에서 응답을 기다리고 있습니다.".into())}
        busy|=v["status"]=="busy";
        let pending=matches!(queue,"queued"|"submitting")||v["queuedChatCount"].as_u64().unwrap_or(0)>0;
        if (busy||start.elapsed().as_secs()>=8)&&!pending&&v["status"]=="idle"{
            return screen::show(a,t,&v,n)
        }
        if start.elapsed().as_secs()>=timeout{return Err(format!("{timeout}초 동안 완료 응답을 받지 못했습니다."))}
        tokio::time::sleep(Duration::from_millis(1200)).await;
    }
}


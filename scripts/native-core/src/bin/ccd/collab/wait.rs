use super::*;
use tokio::time::{Instant,sleep_until,timeout_at};
pub(super) async fn run(c:&Client,a:&Args,path:&str,session:&str,q:&str,watch:&str)->Result<()>{
    let timeout=if a.has("timeout"){a.number("timeout")?.clamp(1000,900000)}else{120000};
    let deadline=Instant::now()+Duration::from_millis(timeout);
    while Instant::now()<deadline{
        let Ok(r)=timeout_at(deadline,c.get(path)).await else{break};
        let v=r?;
        if let Some(row)=select(&v,session,q,watch)?{print(row);return Ok(())}
        sleep_until(deadline.min(Instant::now()+Duration::from_millis(1200))).await
    }
    print(&json!({"status":"timeout","question":q,"subscription":watch}));
    Ok(())
}
fn select<'a>(v:&'a V,session:&str,q:&str,watch:&str)->Result<Option<&'a V>>{
    if !watch.is_empty(){
        let row=list(&v["subscriptions"]).iter().find(|s|s["id"]==watch&&s["subscriberSessionId"]==session)
            .ok_or("해당 세션의 구독을 확인하세요.")?;
        return Ok((row["status"]!="active").then_some(row))
    }
    let rows=list(&v["messages"]);
    if q.is_empty(){
        return Ok(rows.iter().find(|m|m["to"]["sessionId"]==session&&matches!(text(&m["status"]),"delivered"|"manual_ack")))
    }
    let m=rows.iter().find(|m|m["id"]==q&&m["from"]["sessionId"]==session).ok_or("발신한 질문을 찾을 수 없습니다.")?;
    if let Some(id)=m["replyId"].as_str().filter(|s|!s.is_empty()){
        return Ok(rows.iter().find(|r|r["id"]==id))
    }
    Ok((!matches!(text(&m["status"]),"delivered"|"manual_ack"|"in_progress")).then_some(m))
}

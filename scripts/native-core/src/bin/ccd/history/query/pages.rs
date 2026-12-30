use super::*;
pub(super) async fn read(c:&Client,path:&str,n:usize,cursor:u64,order:&str)->Result<V>{
    let start=std::time::Instant::now();
    let mut r=c.get(&format!("{path}&cursor={cursor}&order={}",encode(order))).await?;
    let next=path.replace("&screens=1","&screens=0");
    for _ in 1..8{
        let prev=&r["progress"];
        let Some(pos)=prev["cursor"].as_u64()else{break};
        if list(&r["sessions"]).len()>=n||r["ready"]==true||start.elapsed().as_millis()>1700{break}
        let order=encode(text(&prev["order"]));
        let mut batch=c.get(&format!("{next}&cursor={pos}&order={order}")).await?;
        if !order.is_empty()&&prev["order"]!=batch["progress"]["order"]{
            batch["screens"]=r["screens"].take();
            r=batch;
            continue
        }
        if batch["progress"]["cursor"]==pos&&batch["progress"]["offset"]==prev["offset"]{break}
        let skipped=prev["skipped"].as_u64().unwrap_or(0)+batch["progress"]["skipped"].as_u64().unwrap_or(0);
        batch["progress"]["skipped"]=skipped.into();
        if prev["truncated"]==true{batch["progress"]["truncated"]=true.into()}
        r["progress"]=batch["progress"].take();
        r["ready"]=batch["ready"].take();
        r["ms"]=json!(r["ms"].as_u64().unwrap_or(0)+batch["ms"].as_u64().unwrap_or(0));
        let all=r["sessions"].as_array_mut().ok_or("대화 검색 결과를 확인하세요.")?;
        for row in list(&batch["sessions"]){
            if let Some(old)=all.iter_mut().find(|v|v["sessionId"]==row["sessionId"]){
                *old=row.clone();
            }else{all.push(row.clone())}
        }
        all.sort_by_key(|v|v["idMatch"]!=true);
    }
    Ok(r)
}


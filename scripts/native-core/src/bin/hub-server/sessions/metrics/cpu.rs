use super::*;
type Started=HashMap<String,(u32,u64)>;
async fn active(h:&Hub)->Option<Started>{
    let (terms,_)=h.host.display(&h.auth.token).await.ok()?;
    Some(terms.into_iter().filter_map(|t|{
        if !t["exited"].is_null()||t["operator"]==true||t["agent"]!="codex"{return None}
        let pid=u32::try_from(t["pid"].as_u64()?).ok().filter(|&p|p>0)?;
        Some((t["id"].as_str()?.to_owned(),(pid,t["startedAt"].as_u64()?)))
    }).collect())
}
async fn measure(h:&Hub)->Option<V>{
    let started=active(h).await?;
    if started.is_empty(){return Some(json!({"rows":[]}))}
    let (at,first)=tokio::task::spawn_blocking(move||{
        (Instant::now(),started.into_iter().filter_map(|(id,(pid,start))|{
            Some((id,pid,start,windows::time(pid)?))
        }).collect::<Vec<_>>())
    }).await.ok()?;
    tokio::time::sleep(Duration::from_millis(1800)).await;
    let last=tokio::task::spawn_blocking(move||{
        let elapsed=at.elapsed().as_secs_f64();
        let cores=std::thread::available_parallelism().map_or(1,usize::from) as f64;
        first.into_iter().filter_map(|(id,pid,start,(born,ticks))|{
            let (birth,now)=windows::time(pid)?;
            if born!=birth{return None}
            let pct=(now.checked_sub(ticks)? as f64/1e7/elapsed/cores*100.).min(100.);
            Some((id,pid,start,(pct*10.).round()/10.))
        }).collect::<Vec<_>>()
    }).await.ok()?;
    let current=active(h).await?;
    let mut rows:Vec<_>=last.into_iter().filter_map(|(id,pid,start,pct)|{
        (current.get(&id)==Some(&(pid,start))).then(||json!({"id":id,"pid":pid,"startedAt":start,"pct":pct}))
    }).collect();
    rows.sort_by(|a,b|b["pct"].as_f64().partial_cmp(&a["pct"].as_f64()).unwrap_or(std::cmp::Ordering::Equal));
    Some(json!({"rows":rows}))
}
pub(super) async fn sample(h:&Hub)->Option<V>{
    static RECENT:tokio::sync::Mutex<Option<(Instant,V)>>=tokio::sync::Mutex::const_new(None);
    let requested=Instant::now();
    let mut cache=RECENT.lock().await;
    if let Some((_,v))=cache.as_ref().filter(|(at,_)|*at>=requested){return Some(v.clone())}
    let body=measure(h).await?;
    *cache=Some((Instant::now(),body.clone()));
    Some(body)
}

use super::*;
use tokio::{sync::Notify,time::{Duration,sleep},task::spawn_blocking};
pub(super) static WAKE:Notify=Notify::const_new();
const ERROR:&str="후속 작업의 전달 여부를 확인하세요. 중복 전송을 막기 위해 재시도하지 않았습니다.";
pub fn start(h:Hub){
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        while !*stop.borrow(){
            let active=poll(&h).await;
            tokio::select!{
                _=stop.changed()=>break,
                _=WAKE.notified()=>{},
                _=sleep(Duration::from_secs(5)),if active=>{}
            }
        }
    });
}
async fn poll(h:&Hub)->bool{
    let Ok(Ok(rows))=spawn_blocking(storage::list_rows).await else{return false};
    let pending:Vec<_>=rows.into_iter().filter(|r|r["state"]=="waiting"&&r["proof"]["source"].is_object()).collect();
    if pending.is_empty(){return false}
    let Ok((terms,_))=h.host.display(&h.auth.token).await else{return true};
    let auth=h.auth.clone();
    let Ok(rows)=spawn_blocking(move||pending.into_iter().filter_map(|r|{
        let t=scope::check(&terms,&r["sourceTermId"],&r["proof"]["source"]).ok()?;
        let reply=source::last(t,r["createdAt"].as_u64()?,&auth.token)?;
        Some((r,reply))
    }).collect::<Vec<_>>()).await else{return true};
    for (row,answer) in rows{
        if *h.stop.borrow(){break}
        let Ok(Ok(claim))=spawn_blocking(move||record::claim(&row)).await else{continue};
        let sent=dispatch::send(h.clone(),&claim,&answer).await;
        let _=spawn_blocking(move||storage::update(|rows|{
            let r=rows.iter_mut().find(|p|**p==claim).ok_or(CONFLICT)?;
            match sent{
                Ok(v)=>{for k in ["queueId","spawnedTermId"]{if v[k].is_string(){r[k]=v[k].clone()}}}
                Err(_)=>{r["state"]="error".into();r["lastError"]=ERROR.into()}
            }
            Ok(V::Null)
        })).await;
    }
    true
}

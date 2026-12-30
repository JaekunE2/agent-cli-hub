use super::*;
mod guard;
mod save;
mod deliver;
mod draft;

pub(crate) async fn improvement(h:Hub,mut b:V,remote:bool)->Reply{
    if !guard::valid(&b){return deny(INVALID)}
    if remote&&crate::library::remote::redact(&mut b,&h.auth.token){return deny(INVALID)}
    let safe=crate::redaction::clean(text(&b["prompt"]).trim(),&h.auth.token);
    if safe!=text(&b["prompt"]).trim(){return deny((StatusCode::BAD_REQUEST,"비밀값을 제외하고 다시 입력하세요."))}
    b["prompt"]=json!(safe);
    let auth=h.auth.clone();
    let (status,Json(mut v))=match tokio::spawn(execute(h,b)).await{
        Ok(Ok(v))=>(StatusCode::OK,Json(v)),Ok(Err(e))=>e,Err(_)=>unknown()
    };
    if remote{crate::library::remote::redact(&mut v,&auth.token);}
    (status,Json(v))
}
async fn execute(h:Hub,b:V)->Output{
    let hub=h.clone();
    let copy=b.clone();
    let (mut receipt,job)=spawn_blocking(move||save::reserve(&hub,&copy)).await.map_err(|_|unknown())??;
    if job.is_object(){
        let result=deliver::run(h.clone(),job,&b).await;
        receipt.as_object_mut().unwrap().extend(result.as_object().unwrap().clone());
        receipt=spawn_blocking(move||save::finish(&b,receipt)).await.map_err(|_|unknown())?
            .map_err(|_|unknown())?;
    }
    let mut out=view::pick(&receipt,"id at taskId state termId apiChatId queueId error");
    if out["state"]=="starting"&&now().saturating_sub(out["at"].as_u64().unwrap_or(0))>120_000{
        out["state"]=json!("uncertain");
        out["error"]=json!("이전 실행의 접수 상태를 카드에서 확인하세요.");
    }
    Ok(out)
}

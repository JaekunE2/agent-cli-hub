use super::*;
use state::Active;

pub(super) async fn run(h:Hub,b:V,job:Arc<Active>,sub:bool)->Reply{
    match execute(h,b,job,sub).await{Ok(v)=>ok(v),Err(err)=>err}
}
async fn execute(h:Hub,b:V,job:Arc<Active>,sub:bool)->Result<V>{
    let copy=job.clone();
    let auth=h.auth.clone();
    let (d,body,schema)=tokio::task::spawn_blocking(move||{
        let draft=build::Draft::new(&b,sub,copy.remote)?;
        copy.update(&clean(text(&draft.p["name"]),&auth.token),text(&draft.target["agent"]),18,"작업 폴더와 위키 확인 중")?;
        let prompt=prompt::make(&draft,&auth.token)?;
        let fields=schema::make(&draft);
        Ok::<_,Reply>((draft,prompt,fields))
    }).await.map_err(|_|bad())??;
    let name=clean(text(&d.p["name"]),&h.auth.token);
    let agent=text(&d.target["agent"]);
    job.update(&name,agent,35,"카드와 검증 기준 설계 중")?;
    if body.encode_utf16().count()>24000{return Err(fail(StatusCode::BAD_REQUEST,"계획 입력이 너무 깁니다. 목표 또는 기준 카드 수를 줄여 주세요."))}
    let reply=if agent=="local"{
        local_api::plan(&d.target,body,schema,&job.stop).await?
    }else{
        let choice=d.target.clone();
        let copy=job.clone();
        let port=h.port;
        tokio::task::spawn_blocking(move||provider::run(&choice,&body,schema,port,&copy.stop,120))
            .await.map_err(|_|bad())??
    };
    job.update(&name,agent,90,"담당 경로와 선행 작업 확인 중")?;
    tokio::task::spawn_blocking(move||{
        if let Some(id)=d.p["id"].as_str(){
            let fresh=existing(id).ok_or_else(stale)?;
            if fresh["revision"]!=d.p["revision"]||fresh["cwd"]!=d.p["cwd"]{return Err(stale())}
        }
        let mut result=response::parse(&d,reply,&h.auth.token)?;
        if d.remote{
            for row in result["tasks"].as_array_mut().unwrap(){
                if let Some(m)=row.as_object_mut(){
                    for k in ["account","apiExecution","worktreePath"]{m.remove(k);}
                }
            }
        }
        if job.stop.load(Ordering::Relaxed){return Err(cancelled())}
        choices::issue(&d.p,&result);
        Ok(result)
    }).await.map_err(|_|bad())?
}

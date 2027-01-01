use super::*;
use tokio::task::JoinSet;
pub(super) mod call;
mod progress;
pub(super) async fn run(h:Hub,job:Arc<Job>)->Output{
    let cached=job.clone();
    let (choices,mut reason)=spawn_blocking(move||target::plan(&cached.p,cached.task())).await
        .ok().flatten().ok_or_else(||conflict("검토 역할과 모델 설정을 확인하세요."))?;
    let mut error=deny(IO);
    let mut blocked=HashSet::new();
    let mut n=0;
    for v in choices{
        let agent=text(&v["agent"]).to_owned();
        if blocked.contains(&agent){continue}
        let x=h.clone();
        let copy=job.clone();
        let target=v.clone();
        let mut ev=spawn_blocking(move||evidence::collect(&copy.p,copy.task(),&target,copy.force||n>0,&x.auth.token))
            .await.ok().flatten().ok_or_else(changed)?;
        if ev.context["behavior"]["passed"]==false{
            return Ok(json!({"verdict":"UNVERIFIED","behavior":ev.context["behavior"],"stamp":ev.stamp,
                "reason":"이 작업의 동작 검증에 실패했거나 조건이 달라졌습니다. 검증 결과를 확인하세요."}))
        }
        if !job.force&&n==0{early::reuse(&job,&v,&mut ev).await}
        match batches(&h,&job,v,ev,n,reason).await{
            Ok(value)=>return Ok(value),
            Err((status,Json(e)))=>{
                reason=match text(&e["code"]){
                    "CLI_AUTH"=>{blocked.insert(agent);"auth"},
                    "CLI_RATE_LIMIT"|"MODEL_RATE_LIMIT"=>"rate-limit",
                    "CLI_QUOTA_EXHAUSTED"=>"quota",
                    "CLI_MODEL_UNAVAILABLE"|"MODEL_UNAVAILABLE"=>"unavailable",
                    _=>return Err((status,Json(e))),
                };
                error=(status,Json(e));
                n+=1;
            }
        }
    }
    Err(error)
}
async fn batches(h:&Hub,job:&Arc<Job>,target:V,mut ev:evidence::Evidence,n:usize,reason:&str)->Output{
    let max=batches::limit(&job.p);
    let mut queue=batches::parts(&ev.items,max).into_iter();
    let mut work=JoinSet::new();
    let mut results=vec![];
    let mut failure=None;
    loop{
        let mut launching=vec![];
        while failure.is_none()&&work.len()+launching.len()<max{
            let Some(part)=queue.next()else{break};
            for i in &part{ev.items[*i]["startedAt"]=json!(now())}
            launching.push(part);
        }
        if failure.is_none(){failure=progress::write(h,job,&target,&ev.items,n,reason).await.err()}
        for part in launching.into_iter().filter(|_|failure.is_none()){
            let body=prompt::make(&ev,&part,&h.auth.token);
            let h=h.clone();
            let t=target.clone();
            work.spawn(async move{(part,call::ask(h,&t,body).await)});
        }
        let Some(joined)=work.join_next().await else{break};
        match joined{
            Ok((part,Ok(v)))=>match verdict::apply(&mut ev.items,&part,v,&h.auth.token){
                Some(value)=>results.push(value),
                None=>failure=Some(conflict("검토 결과에 항목별 판정과 근거가 필요합니다.")),
            }
            Ok((_,Err(e)))=>failure=Some(e),
            Err(_)=>failure=Some(deny(IO))
        }
    }
    if let Some(err)=failure{return Err(err)}
    let mut result=verdict::merge(&ev.items,&results);
    result["items"]=V::Array(ev.items);
    result["stamp"]=ev.stamp;
    result["behavior"]=ev.context["behavior"].clone();
    Ok(result)
}

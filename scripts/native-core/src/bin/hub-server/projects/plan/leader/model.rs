use super::*;
use request::Pending;
mod draft;
mod proposal;
pub(super) async fn run(h:Hub,mut pending:Pending)->Result<V>{
    let p=pending.project.p.clone();
    let link=pending.project.link.clone();
    let t=pending.turn.clone();
    let auth=h.auth.clone();
    let input=spawn_blocking(move||draft::build(&p,&link,&t,&auth.token)).await.map_err(|_|bad())?;
    let outcome=match input{
        Ok((d,body,schema))=>ask(&h,d,body,schema).await,
        Err(e)=>Err(e)
    };
    spawn_blocking(move||{
        let result=outcome.and_then(|(d,v)|finish(&h,&mut pending,d,v));
        if let Err(ref err)=result{
            let mut failed=view::pick(&pending.turn,"id version prompt at taskSize decisionVersion");
            failed["state"]=json!("failed");
            failed["reply"]=json!(clean(text(&err.1.0["error"]),&h.auth.token));
            pending.project.save(&h,Some(&failed),true)?;
            return Ok(display::result(&pending.project,&failed))
        }
        result
    }).await.map_err(|_|bad())?
}
async fn ask(h:&Hub,d:build::Draft,body:String,schema:V)->Result<(build::Draft,V)>{
    let target=d.target.clone();
    let port=h.port;
    let stop=AtomicBool::new(false);
    let out=if target["agent"]=="local"{local_api::plan(&target,body,schema,&stop).await?}else{
        spawn_blocking(move||provider::run(&target,&body,schema,port,&stop,120)).await.map_err(|_|bad())??
    };
    Ok((d,out))
}
fn finish(h:&Hub,p:&mut Pending,d:build::Draft,v:V)->Result<V>{
    let t=&mut p.turn;
    t["reply"]=json!(clean(text(&v["reply"]).trim(),&h.auth.token));
    if text(&t["reply"]).is_empty()||text(&t["reply"]).encode_utf16().count()>12000{return Err(bad())}
    t["state"]=json!("answered");
    t["intent"]=v["intent"].clone();
    match text(&v["intent"]){
        "answer" if rows(&v["tasks"]).is_empty()=>{},
        "plan"|"run"=>{
            proposal::fill(&p.project.p,t,&d,v,&h.auth.token)?;
            if t["intent"]=="run"&&!p.plan_first&&t["versionProposal"].is_null(){
                return decision::approve(h,&mut p.project,t,&V::Null)
            }
            if t["intent"]=="run"{t["reply"]=json!("계획을 검토하고 승인하면 실행합니다.")}
            t["intent"]=json!("plan");
            review::proposals(t);
        }
        _=>return Err(bad())
    }
    p.project.save(h,Some(t),false)?;
    Ok(display::result(&p.project,t))
}

use super::*;
mod dispatch;
pub(crate) fn start_forge(h:Hub){
    let mut stop=h.stop.subscribe();
    tokio::spawn(async move{
        let mut round=0;
        while !*stop.borrow(){
            tokio::select!{
                _=stop.changed()=>return,
                _=tokio::time::sleep(std::time::Duration::from_secs(60))=>{}
            }
            round=(round+1)%5;
            for k in [Kind::Session,Kind::Project,Kind::Review]{
                if k==Kind::Review&&round!=0{continue}
                if let Ok(list)=k.all().await{
                    for row in list{
                        if *stop.borrow(){return}
                        if k==Kind::Review{let _=review::collect(&h,&row).await;}
                        else if row["state"]=="watching"{let _=inspect(&h,k,&row).await;}
                    }
                }
            }
        }
    });
}
async fn inspect(h:&Hub,k:Kind,r:&V)->Fetch<()>{
    let pj=k==Kind::Project;
    let q=if pj{json!({"id":r["id"],"task":r["taskId"]})}else{json!({"cwd":r["cwd"]})};
    let t=target::select(h,pj,&q,false).await.map_err(|_|CHANGED)?;
    if !active(&t){return Ok(())}
    let mut patch=r.clone();
    let state=dispatch::process(h,k,&q,&t,r,&mut patch).await?;
    if let Some(state)=state{
        let mut next=patch.clone();
        next["state"]=json!(state);
        next["updatedAt"]=json!(crate::usage::millis());
        k.save(&patch,&next).await?;
        if pj{crate::events::publish(&h.bus,"projects",&json!({"projectId":r["id"]}))}
    }
    Ok(())
}

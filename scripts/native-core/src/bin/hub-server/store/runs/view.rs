use super::*;
pub(super) async fn read(hub:Hub,id:String,run:Option<String>)->Reply{
    let app=app(&id).await?;
    spawn_blocking(move||{
        let (_,db)=disk::snapshot(FILE)?;
        let list=match db.get(&id){
            Some(items)=>items.as_array().ok_or_else(unavailable)?.as_slice(),
            None=>&[],
        };
        let store=json!({"apps":[app]});
        let mask=logs::Mask::new(&app,&hub.auth.token);
        let render=|r:&V|{
            let mut row=mask.public(r);
            if r["status"]=="ok"&&r["appOutput"].is_object(){
                output(&store,r,&mut row);
            }
            row
        };
        if let Some(run)=run{
            return Ok(Json(json!({"run":render(&list[find(list,&id,&run)?])})))
        }
        let selected=list.iter().filter(|r|belongs(r,&id));
        let mut running=false;
        let runs:Vec<_>=selected.map(|r|{
            running|=r["status"]=="running";
            render(r)
        }).collect();
        Ok(Json(json!({"runs":runs,"running":running,"appOutputRetention":archive::retention()})))
    }).await.map_err(|_|unavailable())?
}

fn output(store:&V,r:&V,row:&mut V){
    let snap=json!({"appId":store["apps"][0]["id"],"actionId":r["actionId"]});
    let run=json!({"id":r["runId"],"status":"succeeded","targetSnapshot":snap,"appOutput":r["appOutput"]});
    row["appOutputStatus"]=json!("unavailable");
    let Some(info)=archive::lookup(store,&run,&V::Null)else{return};
    row["appOutputStatus"]=info["status"].clone();
    if matches!(text(&info["status"]),"live"|"archived"){
        row["hasAppOutput"]=json!(true);
        if info["skipped"].is_string(){row["appOutputSkipped"]=info["skipped"].clone()}
    }
    if info["expiresAt"].is_string(){row["appOutputExpiresAt"]=info["expiresAt"].clone()}
}

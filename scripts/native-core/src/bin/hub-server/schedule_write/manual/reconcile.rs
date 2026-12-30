use super::*;
mod outcome;
mod launched;
mod source;
fn pending(r:&V)->bool{
    r["nativeDelivery"]==true&&matches!(r["status"].as_str(),Some("starting"|"running"))
}
pub fn recover(h:Hub){
    tokio::spawn(async move{
        let mut stop=h.stop.subscribe();
        let Some(mut snapshot)=tokio::task::spawn_blocking(||{
            db::load()?["runs"].as_array()?.iter().find(|r|pending(r)).cloned()
        }).await.ok().flatten()else{return};
        loop{
            tokio::select!{
                _=stop.changed()=>return,
                _=tokio::time::sleep(std::time::Duration::from_secs(3))=>{}
            }
            if *stop.borrow(){return}
            if snapshot["nativeApp"]==true{
                let row=snapshot.clone();
                let state=tokio::task::spawn_blocking(move||crate::store::action::scheduled::status(&row))
                    .await.ok().flatten().unwrap_or_default();
                if state.is_null()||state["status"]=="running"{
                    if !outcome::expired(&snapshot){continue}
                }
                let event=if state["status"]=="running"{V::Null}else{state};
                if update(&h,snapshot["id"].clone(),event).await.is_ok(){return}
                continue
            }
            let info=source::read(&h,&snapshot).await.unwrap_or_default();
            if info.is_null()&&!outcome::expired(&snapshot){continue}
            let terms=info["terms"].as_array().map_or(&[][..],Vec::as_slice);
            let seen=if snapshot["nativeFolder"]==true{launched::observe(&snapshot,terms)}else{
                outcome::observe(&snapshot,bound::find(terms,&snapshot["targetSnapshot"]).ok())
            };
            let Some(event)=seen else{continue};
            if let Ok((_,Json(v)))=update(&h,snapshot["id"].clone(),event).await{
                if v["run"]["status"]!="running"{return}
                snapshot["status"]=json!("running");
            }
        }
    });
}
pub async fn update(h:&Hub,id:V,event:V)->Result<Reply>{
    let guard=WRITE.lock().await;
    let h=h.clone();
    tokio::task::spawn_blocking(move||{
        let _guard=guard;
        let (mut data,version)=db::snapshot(true).ok_or(BUSY)?;
        let row=data["runs"].as_array_mut().ok_or(BUSY)?.iter_mut().find(|r|r["id"]==id).ok_or(BUSY)?;
        let changed=pending(row)&&if row["nativeApp"]==true{app::apply(row,&event)?}
            else if row["nativeFolder"]==true{launched::apply(row,&event)?}
            else{outcome::apply(row,&event)?};
        let item=json!({"id":row["scheduleId"]});
        let row=row.clone();
        if changed{edit::persist(&h,&mut data,version,&item,vec![id])?}
        Ok(reply(Status::CREATED,&row,&data["seq"]))
    }).await.map_err(|_|BUSY)?
}

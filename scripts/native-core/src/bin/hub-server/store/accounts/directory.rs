use super::*;
use crate::projects::options;

pub(super) async fn list(q:Params,remote:bool,agy:bool)->Reply{
    spawn_blocking(move||{
        let agent=q.get("agent").map_or("",String::as_str);
        if agent=="agy"&&!agy{return Ok(Json(json!({"accounts":[]})))}
        let mut rows=choices(agent)?;
        options::decorate(agent,&mut rows);
        if remote{
            for row in &mut rows{
                if let Some(id)=row["id"].as_str(){row["id"]=public_id(agent,id).into()}
            }
        }
        if agent=="agy"&&(remote||options::login::current().is_some()){
            let logins=crate::dashboard::google_logins(remote);
            if let Some(active)=logins.iter().find(|r|r["active"]==true){
                let mut selected=json!({"id":active["id"],"label":active["label"],"plan":active["plan"],
                    "googleLogin":true,"active":true});
                if let Some(row)=rows.iter_mut().find(|v|v["id"]==active["id"]){
                    *row=selected;
                }else if remote{
                    // A remote listing grants no permission to bind or switch a local login.
                    selected["id"]="__cli__:agy".into();
                    rows.push(selected);
                }
            }
        }
        Ok(Json(json!({"accounts":rows})))
    }).await.map_err(|_|unavailable())?
}

pub(crate) async fn relay(q:Params,agy:bool)->Fail{
    match list(q,true,agy).await{Ok(v)=>(Code::OK,v),Err(e)=>e}
}

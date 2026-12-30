use super::*;
pub(super) fn scan(completed:bool)->Vec<Event>{
    let mut events=vec![];
    if let Some(snapshot)=crate::projects::snapshot(){
        for p in snapshot.iter(){
            if p["archived"]==true||p["archivedAt"].as_u64().is_some_and(|v|v>0){continue}
            for t in rows(&p["tasks"]){
                let failed=matches!(text(&t["reviewStatus"]),"error"|"merge-blocked"|"rejected");
                if !failed&&(t["stage"]!="done"||!completed){continue}
                let run=&t["lastRun"];
                let started=if run["startedAt"].is_null(){name(&run["termId"])}else{name(&run["startedAt"])};
                let status=if failed{text(&t["reviewStatus"])}else{"done"};
                let target=format!("{}/{}",text(&p["id"]),text(&t["id"]));
                if target.len()>512||target.starts_with('/')||target.ends_with('/')||target.contains(['\\',':']){continue}
                let e=Event{kind:"project",target,occurrence:format!("{status}/{started}"),failed,
                    agent:name(&run["agent"]),code:t["reviewStatus"].clone(),at:crate::usage::millis() as u64};
                events.push(e);
            }
        }
    }
    events
}
pub(in crate::relay::board::activity) async fn inspect(c:&V,f:File,mut d:V)->Result<(File,V),Fail>{
    let (d,changed)=tokio::task::spawn_blocking(move||{
        let mut changed=false;
        for e in scan(!rows(&d["issues"]).is_empty()){changed|=record::event(&mut d,e)?;}
        Ok::<_,Fail>((d,changed))
    }).await.map_err(|_|io())??;
    if !changed{return Ok((f,d))}
    let _=state::save(f,d).await?;
    state::load(c).await
}

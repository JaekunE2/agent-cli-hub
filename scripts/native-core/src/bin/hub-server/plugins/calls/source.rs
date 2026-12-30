use super::*;
use std::collections::{BTreeSet,HashSet};
mod local;

pub(super) async fn days()->Result<BTreeSet<String>>{
    if cfg()?["source"]["type"]!="drive"{return task(local::days).await}
    let rows=drive::list("").await?;
    Ok(rows.iter().filter(|e|e["dir"]==true).filter_map(|e|paths::date(text(&e["name"])).ok()).collect())
}
pub(super) async fn recordings(day:&str)->Result<Vec<V>>{
    let date=day.to_string();
    let (entries,remote)=if cfg()?["source"]["type"]=="drive"{
        (drive::list(day).await?,true)
    }else{(task(move||local::list(&date)).await?,false)};
    let names=entries.iter().filter(|e|e["dir"]!=true).map(|e|text(&e["name"])).collect::<HashSet<_>>();
    let mut out=vec![];
    for e in &entries{
        let name=text(&e["name"]);
        if e["dir"]==true||!paths::audio(name){continue}
        if out.len()>=1000{return Err(LIMIT)}
        let side=format!("{name}.json");
        let mut meta=V::Null;
        if names.contains(side.as_str()){
            if remote{
                meta=drive::meta(day,&side).await.unwrap_or_default()
            }else{
                let key=day.to_owned();
                meta=task(move||{
                    let raw=paths::body(&paths::local()?.join(key).join(side),32768)?;
                    Ok(raw.and_then(|s|serde_json::from_str(&s).ok()).unwrap_or_default())
                }).await.unwrap_or_default();
            }
        }
        let field=|k:&str,alt:&str|clean(if meta[k].is_null(){&meta[alt]}else{&meta[k]},128);
        let info=if meta.is_object(){json!({
            "counterpart":field("counterpart","name"),"number":field("number","number"),
            "time":field("callTime","time"),"durationSec":meta["durationSec"].as_u64(),
            "direction":field("direction","direction")
        })}else{V::Null};
        out.push(json!({"name":name,"size":e["size"].as_u64(),"mtime":e["mtime"].as_f64(),"meta":info}));
    }
    let date=day.to_owned();
    task(move||local::prepare(&date,out)).await
}

use super::*;
use std::collections::HashSet;
use futures_util::{stream,StreamExt};

fn public(v:&V)->Option<V>{
    if let Some(url)=v["url"].as_str(){
        let url=crate::relay::config::endpoint(url)?;
        let mut out=json!({"url":url});
        if let Some(s)=v["adapter"].as_str().filter(|s|matches!(*s,"hub"|"array"|"items"|"github")){
            out["adapter"]=json!(s);
        }
        return Some(out)
    }
    for k in ["path","owner","repo"]{
        if let Some(s)=v[k].as_str(){
            let mut out=json!({});
            out[k]=json!(s);
            return Some(out)
        }
    }
    None
}

pub async fn read(sources:&[V])->Vec<Option<(Vec<V>,String)>>{
    stream::iter(sources.iter().cloned().map(feed::registry)).buffered(4).collect().await
}
pub async fn get(store:&V)->Result<V,Fail>{
    let local=rows(&store["sources"]);
    let shared=feed::shared().await.unwrap_or_default();
    let extra=rows(&shared["sources"]);
    let mut feeds:Vec<_>=local.iter().filter(|s|s["path"].is_string()||s["url"].is_string()).cloned().collect();
    for s in extra{
        if text(&s["url"]).starts_with("https://")&&!feeds.iter().any(|f|f["url"]==s["url"]){
            feeds.push(json!({"url":s["url"],"adapter":s.get("adapter").cloned().unwrap_or(json!("hub"))}))
        }
    }
    let mut owners=vec![];
    for row in extra.iter().chain(local){
        if let Some(owner)=row["owner"].as_str(){
            if !owners.contains(&owner){owners.push(owner)}
        }
    }
    let names=owners.iter().map(|s|s.to_string()).collect::<Vec<_>>();
    let discovered=stream::iter(names.into_iter().map(|s|async move{feed::owner(&s).await})).buffered(4).collect::<Vec<_>>();
    let (found,registries)=tokio::join!(discovered,read(&feeds));
    let mut entries=vec![];
    let mut unavailable=vec![];
    let mut submit=vec![];
    let mut seen=HashSet::new();
    for (source,result) in feeds.iter().zip(registries){
        if let Some((list,url))=result{
            if !url.is_empty()&&!submit.contains(&url){submit.push(url)}
            entries.extend(list.into_iter().filter(|v|seen.insert(text(&v["key"]).to_string())))
        }else if let Some(p)=source["path"].as_str(){unavailable.push(p.to_owned())}
        else if let Some(url)=crate::relay::config::endpoint(text(&source["url"])){unavailable.push(url)}
    }
    asset::remember(local,&entries).await;
    let mut more=vec![];
    for (name,result) in owners.into_iter().zip(found){
        if let Some(V::Array(list))=result{more.extend(list)}else{unavailable.push(name.to_owned())}
    }
    for item in rows(&shared["apps"]).iter().chain(local).chain(&more){
        let Some(repo)=registry::repo(text(&item["repo"]))else{continue};
        let asset=text(&item["asset"]);
        let key=if asset.is_empty(){repo.clone()}else{format!("{repo}:{asset}")};
        if seen.insert(key.clone()){
            entries.push(json!({"repo":repo,"key":key,"asset":asset,"description":text(&item["description"]),
                "name":item["name"].as_str().unwrap_or(&repo)}))
        }
    }
    let sources:Vec<_>=local.iter().filter_map(public).collect();
    Ok(json!({"entries":entries,"sources":sources,"unavailable":unavailable,"submitUrls":submit}))
}

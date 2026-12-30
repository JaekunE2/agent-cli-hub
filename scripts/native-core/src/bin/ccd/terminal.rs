use super::*;
mod select;
mod input;
mod watch;
mod screen;
use select::{label,target,own};
pub(crate) use watch::ready;

pub(super) async fn run(c:&Client,a:&Args)->Result<()>{
    let mut o=c.get("/api/overview").await?;
    let terms=list(&o["terms"]);
    if a.pos(0)=="ls"{
        if a.has("json"){
            o["selfTerm"]=terms.iter().find(|t|own(c,t)&&t["exited"].is_null()).cloned().unwrap_or(V::Null);
            print(&o);
            return Ok(())
        }
        for t in terms{
            let state=if !t["exited"].is_null(){"exited"}else if t["hibernation"]==true{"sleep"}else{text(&t["status"])};
            let marker=if own(c,t){" ← YOU"}else{""};
            let tier=if t["serviceTier"]=="fast"{" fast"}else{""};
            let parent=if let Some(id)=t["parentTermId"].as_str(){format!(" ← t:{id}")}else{String::new()};
            println!("{}  {state}  {} {}{tier}  [{}]{parent}{marker}",label(t),text(&t["agent"]),text(&t["model"]),text(&t["cwd"]))
        }
        for v in list(&o["consoles"]){
            if v["managed"]!=true&&(a.has("all")||v["visible"]==true){
                println!("c:{}  {}",v["id"],text(&v["title"]))
            }
        }
        return Ok(())
    }
    let t=target(terms,a.pos(1))?;
    match a.pos(0){
        "read"=>screen::show(a,t,&screen::get(c,t,a.limit(60)?).await?,a.limit(60)?),
        "wait"=>watch::wait(c,a,t).await,
        _=>input::send(c,a,t).await
    }
}
pub(super) fn session(o:&V,key:&str)->Option<String>{
    let rows=list(&o["terms"]);
    target(rows,key).ok()?.get("sessionId")?.as_str().filter(|s|!s.is_empty()).map(String::from)
}


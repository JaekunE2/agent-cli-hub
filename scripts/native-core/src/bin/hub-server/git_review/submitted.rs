use super::*;
use tokio::sync::Semaphore;

// A delayed event must not snapshot a newly opened terminal or a retargeted folder.
pub(crate) fn submitted(h:&Hub,raw:&str){
    static LIMIT:Semaphore=Semaphore::const_new(2);
    let Ok(event)=serde_json::from_str::<V>(raw)else{return};
    let Some(at)=event["at"].as_u64()else{return};
    let Some(id)=event["id"].as_str()else{return};
    if id.is_empty()||!id.bytes().all(|c|c.is_ascii_digit())||!event["startedAt"].is_u64(){return}
    let Ok(slot)=LIMIT.try_acquire()else{return};
    let h=h.clone();
    tokio::spawn(async move{
        let Ok(terms)=h.host.folders(&h.auth.token).await else{return};
        let Ok(t)=target::owner(&terms,text(&event["id"]),&event["startedAt"])else{return};
        if !text(&event["sessionId"]).is_empty()&&t["sessionId"]!=event["sessionId"]||t["appId"].is_string()||t["projectTask"].is_object(){return}
        let s=scope::Scope::session(t,false);
        if s.cwd!=t["cwd"]||target::current(t).1.is_some(){return}
        let _=tokio::task::spawn_blocking(move||{
            let _slot=slot;
            if (crate::usage::millis() as u64).abs_diff(at)>5000{return}
            let Ok(dir)=directory(&s.cwd)else{return};
            if Path::new(&dir).ancestors().any(|d|d.join(".git").symlink_metadata().is_ok()){
                let Ok(repo)=root(&dir)else{return};
                if read::peers(&repo,&terms,&s.owner)>0{return}
                let _=write::backup::turn::capture(&repo,&s,&event);
            }else{
                if terms.iter().filter(|u|target::eligible(u)&&target::key(u)!=s.owner).any(|u|{
                    Path::new(text(&u["cwd"])).ancestors().any(|d|session::same(d,Path::new(&dir)))
                }){return}
                crate::code::snapshot_turn(&dir,at);
            }
        }).await;
    });
}

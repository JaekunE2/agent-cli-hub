use super::*;
mod skills;
mod learned;
pub(crate) use learned::{install_learned,learned_active,learning_vault};
mod profile;
mod harness;
pub(super) use harness::ticket;
pub fn preview(root:&Path,b:&V,token:&str)->R<V>{harness::preview(root,b,token)}
pub fn apply(root:&Path,key:&str,b:&V,token:&str)->R<V>{
    let mut undo=skills::Undo::default();
    let result=run(root,key,b,token,&mut undo);
    if result.is_err(){undo.restore()?}
    result
}
fn run(root:&Path,key:&str,b:&V,token:&str,undo:&mut skills::Undo)->R<V>{
    let (f,mut m)=object(root.join("manifest.json"))?;
    let selected=if key=="skill"{Some(vec![json!(name(b)?)])}
        else{b["onlySkills"].as_array().cloned()};
    if key=="sync"&&b.get("onlySkills").is_some()&&selected.as_ref().is_none_or(|v|
        v.is_empty()||v.len()>4096||v.iter().any(|n|!n.as_str().is_some_and(valid))){return Err(BAD)}
    let servers=object(root.join("mcp/servers.json"))?.1;
    let mut report=json!({"clis":{}});
    let ids=b["clis"].as_array();
    if b.get("clis").is_some() && ids.is_none_or(|v|v.is_empty()||v.iter().any(|i|!CLIS.contains(&i.as_str().unwrap_or("")))){
        return Err(BAD)
    }
    let mut list=names(&root.join("skills"))?;
    let removed=m["removedSkills"].as_array().into_iter().flatten()
        .filter_map(V::as_str).filter(|n|valid(n)).map(str::to_lowercase)
        .collect::<std::collections::HashSet<_>>();
    if key=="skill"&&s(b,"action")=="delete"{list=vec![name(b)?.to_owned()]}
    else if key=="sync"{
        let present=list.iter().map(|n|n.to_lowercase()).collect::<std::collections::HashSet<_>>();
        list.extend(removed.difference(&present).cloned());
    }
    let changes=match harness::update(root,key,b,&m,token){
        Ok(v)=>v,Err(_) if key=="harness"=>V::Null,Err(e)=>return Err(e),
    };
    if !m["lastSyncSummary"].is_object(){m["lastSyncSummary"]=json!({})}
    for cli in CLIS{
        if ids.is_some_and(|v|!v.iter().any(|i|i==cli)){continue}
        let p=inspect::Profile::load(cli)?;
        let mut failed=changes.is_null();
        let mut linked=0;
        if key=="sync"||key=="skill"{
            for n in &list{
                if selected.as_ref().is_some_and(|set|!set.iter().any(|id|id==n)){continue}
                let cfg=&m["skills"][n];
                let on=!removed.contains(&n.to_lowercase())&&cfg["enabled"]!=false&&targets(cfg,true).as_array().is_some_and(|v|v.iter().any(|id|id==cli));
                match skills::reconcile(root,&p,n,on,undo){
                    Ok(count)=>linked+=count,
                    Err(e) if key=="skill"&&b["action"]=="save"=>return Err(e),
                    Err(_)=>failed=true
                }
            }
        }
        if selected.is_none(){
            failed|=!profile::verified(root,&p,cli,&m,&servers).unwrap_or(false);
        }
        let row=json!({"failed":failed,"linked":linked,"harnessUpdated":changes[cli]==true,"onlySkills":selected,"code":if failed{"SYNC_FAILED"}else{""}});
        report["clis"][cli]=row.clone();
        m["lastSyncSummary"][cli]=row;
    }
    m["lastSyncAt"]=json!(crate::usage::millis());
    f.save(&m)?;
    Ok(report)
}

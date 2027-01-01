use super::*;
use crate::schedule::storage::digest;
mod block;
mod plan;
pub(in crate::snippets::catalog::dispatch) mod ticket;
mod servers;
mod commit;
const ENROLL:&str="data/vault-harness-approvals.json";

pub(super) fn preview(root:&Path,b:&V,token:&str)->R<V>{
    if b.get("onlySkills").is_some()||b["preview"]!=true{return Err(BAD)}
    let (_,manifest)=object(root.join("manifest.json"))?;
    let mut batch=plan::make(root,b,&manifest,token)?;
    let (_,grants)=object(ENROLL)?;
    let config=servers::make(root,b,&mut batch,token,&grants)?;
    let server_proof=(!config.changes.is_empty()).then(||ticket::issue(config.stamp)).transpose()?;
    let proof=ticket::issue(batch.stamp)?;
    Ok(json!({"ok":true,"preview":{"profiles":batch.public,"proof":proof,"auto":batch.auto,"serverProof":server_proof}}))
}

pub(super) fn update(root:&Path,key:&str,b:&V,m:&V,token:&str)->R<V>{
    let confirm=key=="sync"&&(b.get("confirmed").is_some()||b.get("proof").is_some());
    if !confirm && !(key=="harness"&&m["autoLoad"]!=false){return Ok(json!({}))}
    if confirm && (b["confirmed"]!=true || b.get("onlySkills").is_some()){return Err(BAD)}
    let (file,mut grants)=object(ENROLL)?;
    if !confirm&&grants.as_object().is_none_or(|obj|obj.is_empty()){return Ok(json!({}))}
    let available=json!({"clis":CLIS.iter().filter(|&&cli|grants[cli].is_string()).collect::<Vec<_>>()});
    if !confirm&&available["clis"].as_array().is_none_or(|v|v.is_empty()){return Ok(json!({}))}
    let mut batch=plan::make(root,if confirm{b}else{&available},m,token)?;
    if confirm {ticket::consume(s(b,"proof"),&batch.stamp)?}
    let mut result=json!({});
    let mut all=Vec::new();
    if confirm&&b.get("serverProof").is_some(){
        let changes=servers::make(root,b,&mut batch,token,&grants)?;
        ticket::consume(s(b,"serverProof"),&changes.stamp)?;
        grants=changes.grants;
        all=changes.changes;
    }
    for (cli,changes) in batch.items{
        if !confirm && (!batch.auto || grants[cli]!=plan::state(root,&changes,false)){continue}
        let changed=changes.iter().any(|c|c.before.as_deref().unwrap_or_default()!=c.after);
        if !changed && !confirm{continue}
        result[cli]=json!(changed);
        if batch.auto && (!confirm||b["autoUpdate"]==true) && changes.iter().any(|c|!c.after.trim().is_empty()){
            grants[cli]=json!(plan::state(root,&changes,true));
        }else if let Some(map)=grants.as_object_mut(){map.remove(cli);}
        all.extend(changes);
    }
    if !all.is_empty(){commit::apply(&all,&file,&grants)?}
    Ok(result)
}

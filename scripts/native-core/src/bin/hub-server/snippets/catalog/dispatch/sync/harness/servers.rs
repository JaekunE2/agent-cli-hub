use super::*;
use plan::Change;
mod format;
mod json;
mod codex;
mod decide;
mod profile;

struct Edit{name:String,previous:Option<String>,config:Option<V>}
pub(super) struct Batch{
    pub stamp:String,pub changes:Vec<Change>,pub grants:V,
}

pub(super) fn make(root:&Path,b:&V,plan:&mut plan::Plan,token:&str,current:&V)->R<Batch>{
    let all=object(root.join("mcp/servers.json"))?.1;
    let mut grants=current.clone();
    let mut changes=vec![];
    let mut verified=HashMap::new();
    let mut keys=vec![];
    for cli in CLIS{
        if plan.public.get(cli).is_none(){continue}
        let id=digest(json!([root,cli]).to_string().as_bytes());
        if all.as_object().is_none_or(|m|m.is_empty())&&grants["mcp"][&id].is_null(){continue}
        if !grants["mcp"].is_null()&&!grants["mcp"].is_object(){return Err(IO)}
        let mut owners=grants["mcp"][&id].clone();
        if owners.is_null(){owners=json!({})}
        let mut rows=vec![];
        match profile::prepare(root,cli,token,&all,&mut owners,&mut verified,&mut rows){
            Ok(Some(c))=>{
                keys.push(json!([cli,&owners]));
                grants["mcp"][&id]=owners;
                changes.push(c);
            }
            Ok(None)=>{},
            Err(_)=>rows=vec![json!({"name":"MCP","action":"blocked"})],
        }
        plan.public[cli]["servers"]=V::Array(rows);
    }
    let stamp=digest(json!(["mcp",plan.stamp,b["clis"],keys,plan.public,
        plan::state(root,&changes,false),plan::state(root,&changes,true)]).to_string().as_bytes());
    Ok(Batch{stamp,changes,grants})
}

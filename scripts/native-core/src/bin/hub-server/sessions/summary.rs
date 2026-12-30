use super::*;
use sha2::{Digest,Sha256};
type Snapshot=Arc<(String,V)>;
type Entry=(Arc<V>,Snapshot);
static LOCAL:Mutex<Option<Entry>>=Mutex::new(None);
static REMOTE:Mutex<Option<Entry>>=Mutex::new(None);

fn project(g:&V,remote:bool)->V{
    let mut out=json!({"id":g["id"],"name":cut(text(&g["name"]).trim(),60),
        "createdAt":g["createdAt"].as_u64().unwrap_or(0),"hidden":g["hidden"]==true,
        "color":if color(text(&g["color"])){text(&g["color"])}else{"#3b82f6"}});
    if g["muteCompletion"]==true{out["muteCompletion"]=json!(true)}
    if !remote&&g["resources"].is_array(){out["resources"]=group::resources(&g["resources"])}
    let note=g["hasNote"]==true||!text(&g["note"]).is_empty()||!list(&g["wiki"]).is_empty();
    if note||g["noteAt"].is_u64(){
        out["noteAt"]=json!(g["noteAt"].as_u64().unwrap_or(0));
        out["hasNote"]=json!(note);
    }
    out
}
pub(super) fn build(raw:&V,remote:bool)->Result<V>{
    let mut seen=HashSet::new();
    let mut rows=vec![];
    if !raw.is_null()&&!raw["groups"].is_array(){return Err(IO)}
    for g in list(&raw["groups"]){
        let id=text(&g["id"]);
        if !ident(id)||matches!(id,"_ungrouped"|"__proto__"|"constructor"|"prototype")||id.len()>64||!seen.insert(id)||text(&g["name"]).trim().is_empty(){return Err(IO)}
        rows.push(project(g,remote))
    }
    let mut out=json!({"version":1,"assignments":{},"groupOrders":{}});
    out["groups"]=V::Array(rows);
    for (k,v) in raw["assignments"].as_object().into_iter().flatten(){
        if session(k)&&seen.contains(text(v)){out["assignments"][k]=v.clone()}
    }
    for (k,v) in raw["groupOrders"].as_object().into_iter().flatten(){
        if seen.contains(k.as_str())||k=="_ungrouped"{out["groupOrders"][k]=group::order(list(v).iter())}
    }
    Ok(out)
}
pub(super) fn cached(remote:bool)->Result<Snapshot>{
    let mut guard=if remote{&REMOTE}else{&LOCAL}.lock().map_err(|_|IO)?;
    let raw=policy::load(GROUPS).ok_or(IO)?;
    if let Some((prev,v))=&*guard{if Arc::ptr_eq(prev,&raw){return Ok(v.clone())}}
    let view=build(&raw,remote)?;
    let hash=crate::hex(&Sha256::digest(view.to_string().as_bytes())[..10]);
    let value=Arc::new((hash,view));
    *guard=Some((raw,value.clone()));
    Ok(value)
}

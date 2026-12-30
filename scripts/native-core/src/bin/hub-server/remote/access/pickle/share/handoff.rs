use super::*;
mod brief;
mod api;
pub(in crate::remote::access::pickle) use api::route;
mod create;
mod report;
mod notice;
mod dispatch;
mod follow;
pub(super) use follow::follow;
const NAME:&str="handoffs.json";
fn all()->Result<V>{
    let mut v=data(NAME)?;
    if v.get("items").is_none(){v["items"]=json!([])}
    if !v["items"].is_array(){return Err(IO)}
    Ok(v)
}
fn list()->Result<V>{
    let d=all()?;
    let items:Vec<_>=rows(&d["items"]).iter().rev().take(50).cloned().map(public).collect();
    Ok(json!({"handoffs":items}))
}
fn find<'a>(d:&'a mut V,id:&str)->Result<&'a mut V>{
    if !id.starts_with(['h','H'])||id.len()<2||!id[1..].bytes().all(|b|b.is_ascii_digit()){return Err(INVALID)}
    d["items"].as_array_mut().ok_or(IO)?.iter_mut().find(|v|text(&v["id"]).eq_ignore_ascii_case(id)).ok_or(ABSENT)
}
fn edit(h:&Hub,f:impl FnOnce(&mut V)->Result<V>)->Result<V>{
    let _guard=WRITE.lock().map_err(|_|IO)?;
    let path=file(NAME)?;
    let mut d=all()?;
    let out=f(&mut d)?;
    path.save(&d)?;
    status::requests(1,&d);
    crate::events::publish(&h.bus,"pickle",&json!({"type":"handoff"}));
    Ok(out)
}
fn public(mut v:V)->V{
    if let Some(o)=v.as_object_mut(){o.remove("launchId");o.remove("sessionId");o.remove("dotTarget");o.remove("pid");o.remove("jobId");}
    v
}
pub(in crate::remote::access::pickle) fn run(h:&Hub,op:&str,b:&V,internal:bool)->Result<V>{
    if !internal{mode()?;}
    let id=text(&b["id"]);
    let row=match op{
        "list"=>return list(),
        "get"=>{
            let mut d=all()?;
            let r=find(&mut d,id)?;
            return Ok(if internal{let mut v=r.clone();v["brief"]=brief::render(r).into();v}else{public(r.clone())})
        }
        "new"=>create::submit(h,b,internal)?,
        "approve" if internal=>dispatch::decide(h,id,b["ok"].as_bool().ok_or(INVALID)?)?,
        "cancel"=>dispatch::cancel(h,id)?,
        "report" if internal=>return report::add(h,b),
        _=>return Err(DENY)
    };
    Ok(json!({"ok":true,"handoff":public(row)}))
}

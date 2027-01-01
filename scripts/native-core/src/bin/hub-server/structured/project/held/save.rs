use super::*;
pub(super) fn start(h:&Hub,db:File,mut doc:V,req:V)->Result<&'static str>{
    if delivery::seen(&doc,&req)?{return Err(CONFLICT)}
    let item=delivery::prepare(&doc,&req)?;
    doc["pendingProjectReply"]=V::Null;
    delivery::remember(&mut doc,&req,&item);
    delivery::start(&mut doc,item)?;
    receipt::push(&mut doc,&req,"accepted");
    db.save(&doc)?;
    let id=text(&doc["id"]).to_owned();
    runtime::begin(h.clone(),doc,true,false)?;
    view::notify(id);
    crate::events::publish(&h.bus,"recent",&json!({}));
    Ok("accepted")
}

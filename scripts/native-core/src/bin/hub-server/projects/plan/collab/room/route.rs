use super::*;
pub(super) fn init(b:&mut V)->Result<()>{
    if b.is_null(){*b=json!({})}
    if !b.is_object(){return Err(storage())}
    for k in ["members","notices","messages","claimHistory","subscriptions","events","jointReviews"]{
        if b.get(k).is_none(){b[k]=json!([])}
        if !list(&mut b[k])?.iter().all(V::is_object){return Err(storage())}
    }
    for k in ["claims","idempotency"]{
        if b.get(k).is_none(){b[k]=json!({})}
        if !b[k].is_object(){return Err(storage())}
    }
    if !b["team"].is_null()&&!b["team"]["sessions"].is_object(){return Err(storage())}
    Ok(())
}
pub(super) fn run(c:&mut Room,m:&str,path:&[&str],v:&V)->Result<V>{
    match (m,path){
        ("RESERVE",[])=>wake::pick(c),
        ("CHECK",[])=>wake::confirm(c,v,false),
        ("CONFIRM",[])=>wake::confirm(c,v,true),
        ("POST",["wake"])=>wake::configure(c,v),
        ("POST",["dialogue"]) if !c.remote=>wake::meet(c,v),
        ("GET",[])=>snapshot::read(c),
        ("GET",["inbox"])=>messages::inbox(c,v),
        ("GET",["collaborators"])=>members::search(c,v),
        ("GET",["visualization"])=>Ok(diagram::make(c)),
        ("POST",["members"])=>members::register(c,v),
        ("POST",["questions"])=>messages::ask(c,v),
        ("POST",["questions",id,"ack"])=>messages::respond(c,id,v,true),
        ("POST",["questions",id,"reply"])=>messages::respond(c,id,v,false),
        ("POST",["threads",id,op @ ("stop"|"resume")])=>threads::change(c,id,v,*op=="stop"),
        ("POST",["notices"])=>notices::post(c,v),
        ("POST",["notices",id,"read"])=>notices::read(c,id,v),
        ("POST",["claim-next"])=>claims::next(c,v),
        ("POST",["tasks",id,op @ ("claim"|"release")])=>claims::set(c,id,v,*op=="release"),
        ("POST",["subscriptions"])=>events::watch(c,v),
        ("DELETE",["subscriptions",id])=>events::cancel(c,id),
        ("POST",["events"]) if !c.remote=>events::send(c,v),
        ("POST",["reviews"])=>reviews::update(c,v),
        _=>Err(missing())
    }
}

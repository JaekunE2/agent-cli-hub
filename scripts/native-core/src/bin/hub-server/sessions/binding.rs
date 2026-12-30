use super::*;
// First chat assigns the real session ID. Persist the alias before the terminal can disappear.
pub(crate) fn bind(h:&Hub,id:&str,sid:&str,started:u64){
    let old=format!("term:{id}");
    let new=format!("sid:{sid}");
    if !session(&old)||!session(&new){return}
    let Ok(_guard)=WRITE.write()else{return};
    if titles::promote(id,started,sid).is_err(){eprintln!("Session title handoff failed");}
    if groups(&old,&new).is_err(){eprintln!("Session group handoff deferred");}
    if pins(&old,&new).is_err(){eprintln!("Favorite handoff deferred");}
    crate::events::publish(&h.bus,"overview",&json!({}));
}
fn pins(old:&str,new:&str)->Result<()>{
    let raw=policy::load(FAVS).ok_or(IO)?;
    if !list(&raw).iter().any(|k|k==old){return Ok(())}
    let data=disk::File::open(FAVS)?;
    let mut v=data.read()?.ok_or(IO)?;
    let mut found=false;
    let rows=v.as_array_mut().ok_or(IO)?;
    for k in &mut *rows{if *k==old{*k=json!(new)}}
    rows.retain(|k|k!=new||!std::mem::replace(&mut found,true));
    data.save(&v)?;
    policy::invalidate(FAVS);
    Ok(())
}
fn groups(old:&str,new:&str)->Result<()>{
    let raw=policy::load(GROUPS).ok_or(IO)?;
    if raw["assignments"][old].is_null()&&
        !raw["groupOrders"].as_object().into_iter().flat_map(|o|o.values()).any(|a|list(a).iter().any(|v|v==old)){
        return Ok(())
    }
    let (file,mut data)=group::read()?;
    let current=data["assignments"].as_object_mut().ok_or(IO)?.remove(old).unwrap_or_default();
    if data["assignments"][new].is_null()&&current.is_string(){
        data["assignments"][new]=current;
    }
    for arr in data["groupOrders"].as_object_mut().ok_or(IO)?.values_mut(){
        if !list(arr).iter().any(|v|v==old){continue}
        for item in arr.as_array_mut().ok_or(IO)?{if *item==old{*item=json!(new)}}
        *arr=group::order(list(arr).iter());
    }
    group::save(&file,&data)
}
// Persisted terminal keys from a previous PTY host must never identify a new session.
pub(crate) fn available(id:&str)->bool{
    let k=format!("term:{id}");
    let Some(g)=policy::load(GROUPS)else{return false};
    let Some(f)=policy::load(FAVS)else{return false};
    g["assignments"][&k].is_null()&&!list(&f).iter().any(|v|*v==k)&&
        !g["groupOrders"].as_object().into_iter().flat_map(|m|m.values()).any(|a|list(a).iter().any(|v|*v==k))
}

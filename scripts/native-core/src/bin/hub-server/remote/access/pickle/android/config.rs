use super::*;
const FILE:&str="phone-access.json";
fn devices()->Result<(Vec<Device>,String)>{
    let cfg=settings::load()?;
    let a=&cfg["android"];
    if !a.is_object()||a["enabled"]==false{return Err(ABSENT)}
    let grants=data(FILE)?;
    let mut all=vec![];
    if a["devices"].is_array(){
        for (i,v) in rows(&a["devices"]).iter().take(32).enumerate(){
            if !v["target"].is_string(){continue}
            let d=device::load(v,i+1,&grants)?;
            if all.iter().any(|old:&Device|old.id==d.id||old.addr==d.addr){return Err(INVALID)}
            all.push(d)
        }
    }else{all.push(device::load(a,0,&grants)?)}
    let default=all.iter().find(|x|x.id==text(&a["default"])).or_else(||all.first()).ok_or(ABSENT)?.id.clone();
    Ok((all,default))
}
pub(super) fn list()->Result<V>{
    let (all,default)=devices()?;
    let items:Vec<_>=all.iter().map(|d|json!({"id":d.id,"label":d.label,"target":d.addr,
        "scope":d.scope,"remoteAllowed":!d.key.is_empty(),"stamp":d.stamp})).collect();
    Ok(json!({"ok":true,"devices":items,"defaultId":default}))
}
pub(super) fn approve(b:&V)->Result<V>{
    let _guard=WRITE.lock().map_err(|_|IO)?;
    let (all,_)=devices()?;
    let d=all.iter().find(|d|b["id"]==d.id).ok_or(ABSENT)?;
    if b["confirm"]!=true||b["stamp"]!=d.stamp{return Err(COLLISION)}
    let scope=text(&b["scope"]);
    if !matches!(scope,"local"|"remote"|"off")||scope=="remote"&&d.key.is_empty(){return Err(DENY)}
    let mut v=data(FILE)?;
    if scope=="off"{v.as_object_mut().ok_or(IO)?.remove(&d.id);}
    else{v[&d.id]=json!({"stamp":d.stamp,"scope":scope,"at":iso()})}
    file(FILE)?.save(&v)?;
    agent::cancel(&d.id);
    list()
}
pub(super) fn get(id:&str,remote:bool)->Result<Device>{
    let (mut all,default)=devices()?;
    let key=if id.is_empty(){&default[..]}else{id};
    let d=all.drain(..).find(|d|d.id==key).ok_or(ABSENT)?;
    if d.scope=="off"||remote&&d.scope!="remote"{return Err(DENY)}
    Ok(d)
}
pub(super) fn public()->Result<Vec<Device>>{
    Ok(devices()?.0.into_iter().filter(|d|d.scope=="remote").collect())
}
